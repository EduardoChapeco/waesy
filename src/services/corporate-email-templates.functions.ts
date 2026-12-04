import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  assertStoreAccess,
  getServerIdentity,
  MANAGER_ROLES,
  STAFF_ROLES,
} from "@/lib/server-access";
import {
  compileEmailBlocksToTableHtml,
  renderEmailTemplateWithVariables,
  type EmailBuilderBlock,
} from "@/lib/email/email-template-compiler";
import { sanitizeEmailHtml } from "@/lib/email/email-html-sanitizer";
import { extractPlainTextFromEmailHtml } from "@/lib/email/email-content-extractor";

const blockSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["header", "text", "cta", "divider", "footer"]),
  title: z.string().max(200).optional(),
  content: z.string().max(8000).optional(),
  buttonLabel: z.string().max(80).optional(),
  buttonUrl: z.string().max(500).optional(),
  brandColor: z.string().max(20).optional(),
});

export const listCorporateEmailTemplates = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    assertStoreAccess(identity, STAFF_ROLES, storeId);
    const db = getServerClient();

    const [{ data: templates, error: tplErr }, { data: campaigns, error: cmpErr }] = await Promise.all([
      db
        .from("corporate_email_templates")
        .select("*")
        .eq("store_id", storeId)
        .order("updated_at", { ascending: false })
        .limit(50),
      db
        .from("corporate_email_campaigns")
        .select("*")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);

    if (tplErr) throw new Error(tplErr.message);
    if (cmpErr) throw new Error(cmpErr.message);

    return {
      templates: templates || [],
      campaigns: campaigns || [],
    };
  });

export const saveCorporateEmailTemplate = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      templateId: z.string().uuid().optional(),
      name: z.string().trim().min(2).max(120),
      category: z.enum(["general", "transactional", "commercial", "support", "campaign"]).default("general"),
      subjectTemplate: z.string().trim().min(2).max(240),
      bodyHtml: z.string().max(120000).optional(),
      blocks: z.array(blockSchema).optional(),
      variables: z.array(z.string()).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    assertStoreAccess(identity, MANAGER_ROLES, storeId);
    const db = getServerClient();

    let compiledHtml = "";
    let compiledText = "";

    if (data.blocks && data.blocks.length > 0) {
      const compiled = compileEmailBlocksToTableHtml({
        blocks: data.blocks as EmailBuilderBlock[],
      });
      compiledHtml = compiled.html;
      compiledText = compiled.text;
    } else {
      compiledHtml = sanitizeEmailHtml(data.bodyHtml || "", { blockRemoteImages: false }).sanitizedHtml;
      compiledText = extractPlainTextFromEmailHtml(compiledHtml);
    }

    const payload = {
      store_id: storeId,
      name: data.name,
      category: data.category,
      subject_template: data.subjectTemplate,
      body_html: compiledHtml,
      body_text: compiledText || data.subjectTemplate,
      builder_blocks: data.blocks || [],
      variables: data.variables || [],
      updated_at: new Date().toISOString(),
    };

    if (data.templateId) {
      const { data: updated, error } = await db
        .from("corporate_email_templates")
        .update(payload)
        .eq("id", data.templateId)
        .eq("store_id", storeId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return { success: true, template: updated };
    }

    const { data: created, error } = await db
      .from("corporate_email_templates")
      .insert({ ...payload, created_by_profile_id: identity.id })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return { success: true, template: created };
  });

export const createAndScheduleEmailCampaign = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      templateId: z.string().uuid().optional().nullable(),
      name: z.string().trim().min(2).max(140),
      mailboxAddress: z.string().email(),
      subject: z.string().trim().min(2).max(240),
      bodyHtml: z.string().min(1).max(120000),
      scheduledAt: z.string().datetime().optional().nullable(),
      recipientEmails: z.array(z.string().email()).max(500).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    assertStoreAccess(identity, MANAGER_ROLES, storeId);
    const db = getServerClient();

    const cleanHtml = sanitizeEmailHtml(data.bodyHtml, { blockRemoteImages: false }).sanitizedHtml;
    const cleanText = extractPlainTextFromEmailHtml(cleanHtml);

    let targets: Array<{ email: string; name: string }> = [];
    if (data.recipientEmails && data.recipientEmails.length > 0) {
      targets = data.recipientEmails.map((email) => ({ email, name: email.split("@")[0] }));
    } else {
      const { data: leads } = await db
        .from("leads_crm")
        .select("email, full_name")
        .eq("store_id", storeId)
        .not("email", "is", null)
        .limit(200);
      targets = (leads || [])
        .filter((l: any) => typeof l.email === "string" && l.email.includes("@"))
        .map((l: any) => ({ email: l.email.trim().toLowerCase(), name: l.full_name || "Cliente" }));
    }

    const uniqueTargets = Array.from(new Map(targets.map((t) => [t.email, t])).values());
    if (uniqueTargets.length === 0) {
      throw new Error("Nenhum destinatário válido encontrado no CRM ou na lista informada.");
    }

    const scheduledIso = data.scheduledAt || new Date().toISOString();
    const { data: campaign, error } = await db
      .from("corporate_email_campaigns")
      .insert({
        store_id: storeId,
        template_id: data.templateId || null,
        name: data.name,
        mailbox_address: data.mailboxAddress,
        subject: data.subject,
        body_html: cleanHtml,
        body_text: cleanText,
        total_recipients: uniqueTargets.length,
        status: "scheduled",
        scheduled_at: scheduledIso,
        created_by_profile_id: identity.id,
      })
      .select("*")
      .single();

    if (error || !campaign) throw new Error(error?.message || "Erro ao criar campanha.");

    const domain = data.mailboxAddress.split("@")[1] || "waesy.com.br";
    const outboxRows = uniqueTargets.map((target) => {
      const rendered = renderEmailTemplateWithVariables({
        subjectTemplate: data.subject,
        bodyHtmlTemplate: cleanHtml,
        bodyTextTemplate: cleanText,
        vars: { nome: target.name, email: target.email },
      });
      return {
        store_id: storeId,
        campaign_id: campaign.id,
        from_email: data.mailboxAddress,
        from_name: data.name,
        to_emails: [target.email],
        subject: rendered.subject,
        body_text: rendered.text,
        body_html: rendered.html,
        headers: {
          "List-Unsubscribe": `<mailto:unsubscribe@${domain}?subject=unsubscribe>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        scheduled_at: scheduledIso,
        status: "pending",
        created_by_profile_id: identity.id,
      };
    });

    await db.from("corporate_email_outbox").insert(outboxRows);

    return {
      success: true,
      campaign,
      queuedRecipients: uniqueTargets.length,
    };
  });
