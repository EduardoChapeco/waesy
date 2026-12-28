import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { logAuditAction } from "./audit.functions";

/**
 * Returns a list of employees for the store along with their calculated financial balance.
 * Balance is calculated dynamically: Total Unpaid Commissions + Adhoc Credits - Advances/Debits.
 */
export const listEmployeesBalance = createServerFn({ method: "GET" }).handler(async () => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

 // 1. Fetch all store staff profiles via workspace_members
 const { data: storeStaff, error: staffErr } = await supabase
 .from("workspace_members")
 .select("profile_id, role, profiles(full_name)")
 .eq("store_id", identity.store_id);

 if (staffErr || !storeStaff) return [];

 // 2. Fetch all financial records and unpaid commercial commissions for the store in parallel
 const [recordsRes, commissionsRes] = await Promise.all([
   supabase
     .from("employee_financial_records")
     .select("*")
     .eq("store_id", identity.store_id)
     .order("created_at", { ascending: false }),
   supabase
     .from("commissions")
     .select("id, employee_id, commission_amount_cents, status, source_type, created_at")
     .eq("store_id", identity.store_id)
     .in("status", ["pending", "available"])
     .order("created_at", { ascending: false }),
 ]);

 if (recordsRes.error) return [];
 const records = recordsRes.data || [];
 const pendingCommissions = commissionsRes.data || [];

 // 3. Calculate dynamic balance per employee (Total Unpaid Commissions + Adhoc Credits - Advances/Debits)
 return storeStaff.map((staff) => {
 const employeeRecords = records.filter((r) => r.employee_id === staff.profile_id);
 const employeePendingComms = pendingCommissions.filter((c: any) => c.employee_id === staff.profile_id);

 let totalCredits = 0;
 let totalDebits = 0;
 let pendingCommissionsCents = 0;

 employeeRecords.forEach((record) => {
 if (record.amount_cents > 0) {
 totalCredits += record.amount_cents;
 } else {
 totalDebits += Math.abs(record.amount_cents);
 }
 });

 employeePendingComms.forEach((comm: any) => {
 const val = Number(comm.commission_amount_cents || 0);
 pendingCommissionsCents += val;
 if (val >= 0) {
   totalCredits += val;
 } else {
   totalDebits += Math.abs(val);
 }
 });

 const mergedRecentRecords = [
   ...employeeRecords,
   ...employeePendingComms.map((c: any) => ({
     id: c.id,
     store_id: identity.store_id,
     employee_id: c.employee_id,
     amount_cents: Number(c.commission_amount_cents || 0),
     type: "commission",
     source: "commissions",
     description: `Comissão pendente (${c.source_type || "order"})`,
     created_at: c.created_at,
   })),
 ].sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

 return {
 id: staff.profile_id,
 name: (staff.profiles as any)?.full_name || "Colaborador",
 role: staff.role,
 pendingCommissionsCents,
 balanceCents: totalCredits - totalDebits,
 recentRecords: mergedRecentRecords.slice(0, 5),
 };
 });
});

/**
 * Register a financial event for an employee (e.g., Cash Advance, Manual Bonus)
 */
export const registerFinancialEvent = createServerFn({ method: "POST" })
 .validator(
 z.object({
 employeeId: z.string().uuid(),
 amountCents: z.number(),
 type: z.enum(["commission", "advance", "adjustment", "salary"]),
 description: z.string().min(3),
 }),
 )
 .handler(async ({ data: { employeeId, amountCents, type, description } }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "finance"]);

 // If it's an advance (vale), it should be a negative amount
 let finalAmount = amountCents;
 if (type === "advance" && finalAmount > 0) {
 finalAmount = -finalAmount;
 }

 const { data: record, error } = await supabase
 .from("employee_financial_records")
 .insert({
 store_id: identity.store_id,
 employee_id: employeeId,
 authorized_by: identity.id,
 amount_cents: finalAmount,
 type,
 description,
 })
 .select("id")
 .single();

 if (!error && record) {
   // Se for vale/adiantamento (advance) ou pagamento de salário/comissão em dinheiro, debita do caixa aberto e registra despesa
   if (type === "advance" && finalAmount < 0) {
     try {
       // 1. Débito no Caixa Ativo (se houver turno aberto)
       const { data: openRegister } = await supabase
         .from("cash_registers")
         .select("id")
         .eq("store_id", identity.store_id)
         .eq("status", "open")
         .order("opened_at", { ascending: false })
         .limit(1)
         .maybeSingle();

       if (openRegister) {
         const { error: cashEntryErr } = await supabase.from("cash_register_entries").insert({
           cash_register_id: openRegister.id,
           order_id: null,
           amount_cents: finalAmount,
           entry_type: "cash",
           payment_method: "cash",
           notes: `Vale / Adiantamento: ${description}`,
           created_by: identity.id,
           channel_source: "hr_payroll",
           marketplace_fee_cents: 0,
           net_payout_cents: finalAmount,
           external_reference_id: record.id,
         });
         if (cashEntryErr) {
           console.warn("[hr.functions] Falha ao lançar vale no cash_register_entries:", cashEntryErr.message);
         }
       }

       // 2. Lançamento no DRE / Transações Financeiras da Loja
       const { error: finTxErr } = await supabase.from("financial_transactions").insert({
         store_id: identity.store_id,
         type: "expense_other",
         amount_cents: finalAmount,
         description: `Vale / Adiantamento de Colaborador: ${description}`,
         category: "payroll",
         reference_date: new Date().toISOString().slice(0, 10),
         created_by: identity.id,
       });
       if (finTxErr) {
         console.warn("[hr.functions] Falha ao lançar vale em financial_transactions:", finTxErr.message);
       }
     } catch (syncErr) {
       console.warn("[hr.functions] Aviso na sincronização de vale com caixa/DRE:", syncErr);
     }
   }
 }

 if (error) {
 throw new Error("Erro ao lançar evento financeiro: " + error.message);
 }

 // Immutable audit log
 await logAuditAction(
 identity,
 "FINANCIAL_EVENT_REGISTERED",
 "employee_financial_records",
 record.id,
 {
 employeeId,
 amountCents: finalAmount,
 type,
 description,
 },
 );

 return { status: "success", recordId: record.id };
 });

// ---------------------------------------------------------------------------
// 1. PONTO ELETRÔNICO (TIME TRACKING & GEOLOCATION)
// ---------------------------------------------------------------------------
export const recordTimeClock = createServerFn({ method: "POST" })
 .validator(
 z.object({
 employeeId: z.string().uuid(),
 entryType: z.enum([
 "clock_in",
 "lunch_out",
 "lunch_in",
 "clock_out",
 "break_out",
 "break_in",
 "overtime_in",
 "overtime_out",
 ]),
 source: z.enum(["web", "mobile_pwa", "biometric_terminal", "supervisor_manual"]).default("web"),
 geolocation: z.object({
 latitude: z.number().optional(),
 longitude: z.number().optional(),
 accuracy: z.number().optional(),
 address: z.string().optional(),
 }).default({}),
 photoUrl: z.string().optional(),
 ipAddress: z.string().optional(),
 userAgent: z.string().optional(),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();

 // Validar que o colaborador pertence à loja do workspace
 const { data: employee, error: empErr } = await supabase
 .from("employees")
 .select("id, store_id, profile_id, full_name")
 .eq("id", data.employeeId)
 .eq("store_id", identity.store_id)
 .single();

 if (empErr || !employee) {
 throw new Error("Colaborador não encontrado ou não pertence a esta empresa.");
 }
 assertStoreAccess(identity);
 const isHrOrMgr = ["owner", "admin", "manager", "finance", "rh", "recruiter", "gerente", "financeiro"].includes(
   String(identity.role || "").toLowerCase(),
 );
 if (!isHrOrMgr && employee.profile_id && employee.profile_id !== identity.id) {
   throw new Error("Você só pode registrar batida de ponto para o seu próprio cadastro.");
 }

 const { data: entry, error } = await supabase
 .from("employee_time_entries")
 .insert({
 store_id: identity.store_id,
 employee_id: data.employeeId,
 entry_type: data.entryType,
 source: data.source,
 geolocation: data.geolocation,
 photo_url: data.photoUrl,
 ip_address: data.ipAddress,
 user_agent: data.userAgent,
 status: "verified",
 })
 .select()
 .single();

 if (error) {
 throw new Error("Erro ao registrar batida de ponto: " + error.message);
 }

 return { status: "success", entry };
 });

export const listEmployeeTimeEntries = createServerFn({ method: "GET" })
 .validator(
 z.object({
 employeeId: z.string().uuid().optional(),
 startDate: z.string().optional(),
 endDate: z.string().optional(),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity);

 const isHrOrMgr = ["owner", "admin", "manager", "finance", "rh", "recruiter", "gerente", "financeiro"].includes(
   String(identity.role || "").toLowerCase(),
 );

 let query = supabase
 .from("employee_time_entries")
 .select("*, employee:employees(id, full_name, job_title, profile_id)")
 .eq("store_id", identity.store_id)
 .order("recorded_at", { ascending: false });

 if (!isHrOrMgr) {
   const { data: ownEmp } = await supabase
     .from("employees")
     .select("id")
     .eq("store_id", identity.store_id)
     .eq("profile_id", identity.id)
     .maybeSingle();
   if (!ownEmp?.id) return [];
   if (data?.employeeId && data.employeeId !== ownEmp.id) {
     throw new Error("Acesso negado: colaboradores só podem consultar o próprio registro de ponto.");
   }
   query = query.eq("employee_id", ownEmp.id);
 } else if (data?.employeeId) {
 query = query.eq("employee_id", data.employeeId);
 }
 if (data?.startDate) {
 query = query.gte("recorded_at", data.startDate);
 }
 if (data?.endDate) {
 query = query.lte("recorded_at", data.endDate);
 }

 const { data: entries, error } = await query;
 if (error) {
 throw new Error("Erro ao listar pontos: " + error.message);
 }

 return entries || [];
 });

export const adjustTimeEntry = createServerFn({ method: "POST" })
 .validator(
 z.object({
 entryId: z.string().uuid(),
 reason: z.string().min(5, "Justificativa obrigatória"),
 newRecordedAt: z.string().datetime().optional(),
 newEntryType: z.enum([
 "clock_in",
 "lunch_out",
 "lunch_in",
 "clock_out",
 "break_out",
 "break_in",
 "overtime_in",
 "overtime_out",
 ]).optional(),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager"]);

 const updates: Record<string, unknown> = {
 status: "adjusted",
 adjustment_reason: data.reason,
 adjusted_by: identity.id,
 adjusted_at: new Date().toISOString(),
 };

 if (data.newRecordedAt) updates.recorded_at = data.newRecordedAt;
 if (data.newEntryType) updates.entry_type = data.newEntryType;

 const { data: updated, error } = await supabase
 .from("employee_time_entries")
 .update(updates)
 .eq("id", data.entryId)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) {
 throw new Error("Erro ao ajustar ponto: " + error.message);
 }

 return { status: "success", entry: updated };
 });

// ---------------------------------------------------------------------------
// 2. HOLERITES & FOLHA DE PAGAMENTO (PAYSLIPS)
// ---------------------------------------------------------------------------
export const issuePayslip = createServerFn({ method: "POST" })
 .validator(
 z.object({
 employeeId: z.string().uuid(),
 referencePeriod: z.string().regex(/^[0-9]{4}-[0-9]{2}$/, "Formato deve ser YYYY-MM"),
 grossSalaryCents: z.number().int().min(0),
 inssDiscountCents: z.number().int().min(0).default(0),
 irrfDiscountCents: z.number().int().min(0).default(0),
 fgtsProvisionCents: z.number().int().min(0).default(0),
 transportVoucherDiscountCents: z.number().int().min(0).default(0),
 mealVoucherDiscountCents: z.number().int().min(0).default(0),
 otherDiscountsCents: z.number().int().min(0).default(0),
 bonusAdditionsCents: z.number().int().min(0).default(0),
 overtimePayCents: z.number().int().min(0).default(0),
 salaryBreakdown: z.array(z.object({
 code: z.string(),
 description: z.string(),
 type: z.enum(["earning", "deduction", "neutral"]),
 amount_cents: z.number().int(),
 })).default([]),
 pdfDocumentUrl: z.string().optional(),
 paymentDate: z.string().optional(),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "finance"]);

 const totalEarnings = data.grossSalaryCents + data.bonusAdditionsCents + data.overtimePayCents;
 const totalDeductions = data.inssDiscountCents + data.irrfDiscountCents + data.transportVoucherDiscountCents + data.mealVoucherDiscountCents + data.otherDiscountsCents;
 const netSalaryCents = Math.max(0, totalEarnings - totalDeductions);

 const { data: payslip, error } = await supabase
 .from("employee_payslips")
 .upsert({
 store_id: identity.store_id,
 employee_id: data.employeeId,
 reference_period: data.referencePeriod,
 gross_salary_cents: data.grossSalaryCents,
 net_salary_cents: netSalaryCents,
 inss_discount_cents: data.inssDiscountCents,
 irrf_discount_cents: data.irrfDiscountCents,
 fgts_provision_cents: data.fgtsProvisionCents,
 transport_voucher_discount_cents: data.transportVoucherDiscountCents,
 meal_voucher_discount_cents: data.mealVoucherDiscountCents,
 other_discounts_cents: data.otherDiscountsCents,
 bonus_additions_cents: data.bonusAdditionsCents,
 overtime_pay_cents: data.overtimePayCents,
 salary_breakdown: data.salaryBreakdown,
 pdf_document_url: data.pdfDocumentUrl,
 payment_date: data.paymentDate,
 status: "issued",
 }, { onConflict: "employee_id, reference_period" })
 .select()
 .single();

 if (error) {
 throw new Error("Erro ao emitir holerite: " + error.message);
 }

 return { status: "success", payslip };
 });

export const listEmployeePayslips = createServerFn({ method: "GET" })
  .validator(
    z.object({
      employeeId: z.string().uuid().optional(),
      period: z.string().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const isHrOrMgr = [
      "owner",
      "admin",
      "manager",
      "finance",
      "rh",
      "recruiter",
      "gerente",
      "financeiro",
    ].includes(String(identity.role || "").toLowerCase());

    let query = supabase
      .from("employee_payslips")
      .select("*, employee:employees(id, full_name, job_title, profile_id)")
      .eq("store_id", identity.store_id)
      .order("reference_period", { ascending: false });

    if (!isHrOrMgr) {
      const { data: ownEmp } = await supabase
        .from("employees")
        .select("id")
        .eq("store_id", identity.store_id)
        .eq("profile_id", identity.id)
        .maybeSingle();
      if (!ownEmp?.id) return [];
      if (data?.employeeId && data.employeeId !== ownEmp.id) {
        throw new Error("Acesso negado: colaboradores só podem consultar os próprios holerites.");
      }
      query = query.eq("employee_id", ownEmp.id);
    } else if (data?.employeeId) {
      query = query.eq("employee_id", data.employeeId);
    }
    if (data?.period) {
      query = query.eq("reference_period", data.period);
    }

    const { data: payslips, error } = await query;
    if (error) {
      throw new Error("Erro ao listar holerites: " + error.message);
    }

    return payslips || [];
  });

export const acknowledgePayslip = createServerFn({ method: "POST" })
  .validator(
    z.object({
      payslipId: z.string().uuid(),
      acknowledgedIp: z.string().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const { data: existing, error: fetchErr } = await supabase
      .from("employee_payslips")
      .select("id, store_id, employee_id, employee:employees(profile_id)")
      .eq("id", data.payslipId)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (fetchErr || !existing) {
      throw new Error("Holerite não encontrado para esta loja.");
    }

    const ownerProfileId = (existing as any)?.employee?.profile_id;
    const isHrOrMgr = ["owner", "admin", "manager", "rh", "gerente"].includes(
      String(identity.role || "").toLowerCase(),
    );
    if (!isHrOrMgr && ownerProfileId !== identity.id) {
      throw new Error("Acesso negado: você só pode assinar o próprio holerite.");
    }

    const { data: payslip, error } = await supabase
      .from("employee_payslips")
      .update({
        status: "acknowledged",
        acknowledged_at: new Date().toISOString(),
        acknowledged_ip: data.acknowledgedIp || "0.0.0.0",
      })
      .eq("id", data.payslipId)
      .eq("store_id", identity.store_id)
      .select()
      .single();

    if (error) {
      throw new Error("Erro ao confirmar recebimento de holerite: " + error.message);
    }

    return { status: "success", payslip };
  });

// ---------------------------------------------------------------------------
// 3. SOLICITAÇÕES DO COLABORADOR (REQUESTS & VALES)
// ---------------------------------------------------------------------------
export const listMyEmployeeRequests = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        employeeId: z.string().uuid().optional(),
        status: z.string().optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const isHrOrMgr = [
      "owner",
      "admin",
      "manager",
      "finance",
      "rh",
      "recruiter",
      "gerente",
      "financeiro",
    ].includes(String(identity.role || "").toLowerCase());

    let query = supabase
      .from("employee_requests")
      .select("*, employee:employees(id, full_name, job_title, profile_id)")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (!isHrOrMgr) {
      const { data: ownEmp } = await supabase
        .from("employees")
        .select("id")
        .eq("store_id", identity.store_id)
        .eq("profile_id", identity.id)
        .maybeSingle();
      if (!ownEmp?.id) return [];
      if (data?.employeeId && data.employeeId !== ownEmp.id) {
        throw new Error("Acesso negado: colaboradores só podem listar as próprias solicitações.");
      }
      query = query.eq("employee_id", ownEmp.id);
    } else if (data?.employeeId) {
      query = query.eq("employee_id", data.employeeId);
    }

    if (data?.status && data.status !== "all") {
      query = query.eq("status", data.status);
    }

    const { data: rows, error } = await query;
    if (error) throw new Error("Erro ao listar solicitações: " + error.message);
    return rows || [];
  });

export const createEmployeeRequest = createServerFn({ method: "POST" })
  .validator(
    z.object({
      employeeId: z.string().uuid(),
      requestType: z.enum([
        "salary_advance",
        "leave_absence",
        "vacation",
        "time_adjustment",
        "reimbursement",
        "document_copy",
        "other",
      ]),
      title: z.string().min(2),
      description: z.string().min(5),
      amountCents: z.number().int().min(0).optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      attachmentUrls: z.array(z.string()).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const { data: targetEmp, error: empErr } = await supabase
      .from("employees")
      .select("id, store_id, profile_id")
      .eq("id", data.employeeId)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (empErr || !targetEmp) {
      throw new Error("Colaborador não encontrado para esta loja.");
    }

    const isHrOrMgr = [
      "owner",
      "admin",
      "manager",
      "finance",
      "rh",
      "gerente",
      "financeiro",
    ].includes(String(identity.role || "").toLowerCase());
    if (!isHrOrMgr && targetEmp.profile_id !== identity.id) {
      throw new Error("Acesso negado: você só pode criar solicitações para o próprio cadastro.");
    }

    const { data: request, error } = await supabase
      .from("employee_requests")
      .insert({
        store_id: identity.store_id,
        employee_id: data.employeeId,
        request_type: data.requestType,
        title: data.title,
        description: data.description,
        amount_cents: data.amountCents,
        start_date: data.startDate,
        end_date: data.endDate,
        attachment_urls: data.attachmentUrls,
        status: "pending",
      })
      .select()
      .single();

    if (error) {
      throw new Error("Erro ao criar solicitação: " + error.message);
    }

    return { status: "success", request };
  });

export const reviewEmployeeRequest = createServerFn({ method: "POST" })
 .validator(
 z.object({
 requestId: z.string().uuid(),
 status: z.enum(["approved", "rejected", "under_review"]),
 reviewerNotes: z.string().optional(),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

 const { data: reviewed, error } = await supabase
 .from("employee_requests")
 .update({
 status: data.status,
 reviewer_id: identity.id,
 reviewer_notes: data.reviewerNotes,
 reviewed_at: new Date().toISOString(),
 })
 .eq("id", data.requestId)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) {
 throw new Error("Erro ao revisar solicitação: " + error.message);
 }

 return { status: "success", request: reviewed };
 });

export const registerMedicalCertificate = createServerFn({ method: "POST" })
  .validator(
    z.object({
      employeeId: z.string().uuid(),
      startDate: z.string(),
      endDate: z.string(),
      daysCount: z.number().int().min(1).default(1),
      cidCode: z.string().optional(),
      doctorCrm: z.string().optional(),
      doctorName: z.string().optional(),
      clinicName: z.string().optional(),
      description: z.string().min(3),
      attachmentUrl: z.string().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const { data: request, error } = await supabase
      .from("employee_requests")
      .insert({
        store_id: identity.store_id,
        employee_id: data.employeeId,
        request_type: "leave_absence",
        title: `Atestado Médico (${data.daysCount} dias) - CID: ${data.cidCode || "Não Informado"}`,
        description: data.description,
        start_date: data.startDate,
        end_date: data.endDate,
        attachment_urls: data.attachmentUrl ? [data.attachmentUrl] : [],
        status: "approved",
        reviewer_id: identity.id,
        reviewer_notes: `Atestado registrado e abonado pelo RH em ${new Date().toLocaleDateString("pt-BR")}. Médico: ${data.doctorName || "N/I"} (CRM ${data.doctorCrm || "N/I"}).`,
        reviewed_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      throw new Error("Erro ao registrar atestado médico: " + error.message);
    }

    return { status: "success", request };
  });

// ---------------------------------------------------------------------------
// 4. AUTENTICAÇÃO DE TERMINAL COM PIN
// ---------------------------------------------------------------------------
export const authenticateEmployeePin = createServerFn({ method: "POST" })
 .validator(
 z.object({
 employeeId: z.string().uuid(),
 pin: z.string().min(4).max(8),
 terminalDeviceId: z.string(),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity);

 // Buscar PIN do colaborador
 const { data: pinRecord, error } = await supabase
 .from("employee_pins")
 .select("*")
 .eq("employee_id", data.employeeId)
 .eq("store_id", identity.store_id)
 .single();

 if (error || !pinRecord || !pinRecord.is_active) {
 throw new Error("PIN não cadastrado ou inativo.");
 }

 // Verificar bloqueio
 if (pinRecord.locked_until && new Date(pinRecord.locked_until) > new Date()) {
 throw new Error("Terminal bloqueado temporariamente por excesso de tentativas incorretas.");
 }

 // Validação de hash em tempo constante (evita timing attack)
 const crypto = await import("crypto");
 const testHashBuf = Buffer.from(
   crypto.createHash("sha256").update(data.pin + pinRecord.salt).digest("hex"),
   "utf8",
 );
 const storedHashBuf = Buffer.from(String(pinRecord.pin_hash || ""), "utf8");
 const isPinMatch =
   testHashBuf.length === storedHashBuf.length &&
   crypto.timingSafeEqual(testHashBuf, storedHashBuf);

 if (!isPinMatch) {
 const failed = pinRecord.failed_attempts + 1;
 const updates: Record<string, unknown> = { failed_attempts: failed };
 if (failed >= 5) {
 updates.locked_until = new Date(Date.now() + 15 * 60000).toISOString(); // 15 min lock
 }
 await supabase.from("employee_pins").update(updates).eq("id", pinRecord.id);

 // Log de falha
 await supabase.from("employee_pin_audit_logs").insert({
 store_id: identity.store_id,
 employee_id: data.employeeId,
 attempt_type: "auth_failed",
 terminal_device_id: data.terminalDeviceId,
 details: { attempts: failed },
 });

 throw new Error("PIN incorreto.");
 }

 // Sucesso: resetar falhas e criar sessão de contexto
 await supabase.from("employee_pins").update({
 failed_attempts: 0,
 locked_until: null,
 last_used_at: new Date().toISOString(),
 }).eq("id", pinRecord.id);

 const sessionToken = "PIN_SESS_" + crypto.randomBytes(24).toString("hex");
 const { data: session } = await supabase.from("employee_context_sessions").insert({
 store_id: identity.store_id,
 employee_id: data.employeeId,
 terminal_device_id: data.terminalDeviceId,
 session_token: sessionToken,
 expires_at: new Date(Date.now() + 8 * 3600000).toISOString(), // 8h
 }).select().single();

 await supabase.from("employee_pin_audit_logs").insert({
 store_id: identity.store_id,
 employee_id: data.employeeId,
 attempt_type: "auth_success",
 terminal_device_id: data.terminalDeviceId,
 details: { sessionId: session?.id },
 });

 return { status: "success", sessionToken };
 });

// ---------------------------------------------------------------------------
// 5. RESOLUÇÃO DINÂMICA DE COLABORADOR / EMPREGADO LOGADO
// ---------------------------------------------------------------------------
export const getMyEmployeeRecord = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  if (!identity?.id) return null;

  const supabase = getServerClient();
  const { data: employee } = await supabase
    .from("employees")
    .select("id, store_id, profile_id, full_name, job_title, department_id, hire_date, stores(id, name, logo_url)")
    .or(`profile_id.eq.${identity.id},email.eq.${identity.email || ""}`)
    .order("created_at", { ascending: false })
    .maybeSingle();

  if (employee) {
    return {
      ...employee,
      recordKind: "employee" as const,
      hasHrRecord: true,
      department: (employee as any).department_id || null,
      admission_date: (employee as any).hire_date || null,
    };
  }

  // Fallback para membro de equipe de workspace SEM inventar `id = profile_id`
  // (evita violação de FK em employee_time_entries / employee_payslips / employee_requests)
  const { data: member } = await supabase
    .from("workspace_members")
    .select("profile_id, role, store_id, stores(id, name, logo_url)")
    .eq("profile_id", identity.id)
    .maybeSingle();

  if (member) {
    return {
      id: null,
      recordKind: "workspace_member" as const,
      hasHrRecord: false,
      profile_id: member.profile_id,
      store_id: member.store_id,
      full_name: identity.name || identity.fullName || "Colaborador",
      job_title: member.role || "Membro de Equipe",
      department: "Operações",
      stores: (member as any)?.stores || null,
    };
  }

  return null;
});

/**
 * Extrato real de comissões internas (`public.commissions`) do próprio colaborador/profissional
 * (salão, barbearia, clínica, OS técnica, PDV, pedidos, pacotes e turismo).
 */
export const listMyCommissions = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        competenceMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        limit: z.number().int().min(1).max(200).default(100).optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      return {
        items: [],
        summary: {
          pendingCents: 0,
          availableCents: 0,
          paidCents: 0,
          reversedCents: 0,
          totalActiveCents: 0,
          totalCount: 0,
        },
      };
    }

    const supabase = getServerClient();
    let query = supabase
      .from("commissions")
      .select(
        "id, store_id, order_id, source_type, source_id, commission_amount_cents, status, metadata, created_at, paid_at",
      )
      .eq("employee_id", identity.id)
      .order("created_at", { ascending: false })
      .limit(data?.limit ?? 100);

    if (identity.store_id) {
      query = query.eq("store_id", identity.store_id);
    }

    if (data?.competenceMonth) {
      const [y, m] = data.competenceMonth.split("-").map(Number);
      const startIso = new Date(Date.UTC(y, m - 1, 1)).toISOString();
      const endIso = new Date(Date.UTC(y, m, 1)).toISOString();
      query = query.gte("created_at", startIso).lt("created_at", endIso);
    }

    const { data: rows, error } = await query;
    if (error) {
      console.warn("[hr.functions] listMyCommissions warning:", error.message);
      return {
        items: [],
        summary: {
          pendingCents: 0,
          availableCents: 0,
          paidCents: 0,
          reversedCents: 0,
          totalActiveCents: 0,
          totalCount: 0,
        },
      };
    }

    const items = rows || [];
    const summary = items.reduce(
      (acc, row: any) => {
        const amt = Math.max(0, Math.round(Number(row.commission_amount_cents ?? row.amount_cents ?? 0)));
        if (row.status === "pending") acc.pendingCents += amt;
        else if (row.status === "available") acc.availableCents += amt;
        else if (row.status === "paid") acc.paidCents += amt;
        else if (row.status === "reversed" || row.status === "cancelled") {
          acc.reversedCents += amt;
        }
        return acc;
      },
      {
        pendingCents: 0,
        availableCents: 0,
        paidCents: 0,
        reversedCents: 0,
        totalActiveCents: 0,
        totalCount: items.length,
      },
    );
    summary.totalActiveCents =
      summary.pendingCents + summary.availableCents + summary.paidCents;

    return { items, summary };
  });

// ---------------------------------------------------------------------------
// 6. DOCUMENTOS CORPORATIVOS, MANUAIS & POLÍTICAS
// ---------------------------------------------------------------------------
export interface CompanyDocumentDTO {
  id: string;
  store_id: string;
  title: string;
  description: string | null;
  category: "politica" | "manual" | "procedimento" | "formulario" | "geral";
  file_url: string | null;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  is_required_reading: boolean;
  version: string;
  created_at: string;
  has_read?: boolean;
}

export const listCompanyDocuments = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
        category: z.enum(["politica", "manual", "procedimento", "formulario", "geral"]).optional(),
      })
      .optional(),
  )
  .handler(async ({ data }): Promise<CompanyDocumentDTO[]> => {
    const identity = await getServerIdentity().catch(() => null);
    const db = getServerClient();

    const targetStoreId = data?.storeId || identity?.store_id;

    try {
      let query = db
        .from("company_documents")
        .select("*, company_document_reads(id, employee_id)")
        .order("created_at", { ascending: false });

      if (targetStoreId) {
        query = query.eq("store_id", targetStoreId);
      }
      if (data?.category) {
        query = query.eq("category", data.category);
      }

      const { data: rows, error } = await query;
      if (error || !rows) return [];

      return rows.map((r: any) => ({
        id: r.id,
        store_id: r.store_id,
        title: r.title,
        description: r.description,
        category: r.category,
        file_url: r.file_url,
        file_name: r.file_name,
        file_type: r.file_type,
        file_size: r.file_size,
        is_required_reading: r.is_required_reading,
        version: r.version,
        created_at: r.created_at,
        has_read: (r.company_document_reads || []).some(
          (read: any) => read.employee_id === identity?.id,
        ),
      }));
    } catch {
      return [];
    }
  });

export const acknowledgeCompanyDocumentRead = createServerFn({ method: "POST" })
  .validator(
    z.object({
      documentId: z.string().uuid(),
      employeeId: z.string(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para confirmar leitura.");
    }

    const db = getServerClient();
    const { data: docRow } = await db
      .from("company_documents")
      .select("id, store_id")
      .eq("id", data.documentId)
      .maybeSingle();

    const isSelf = identity.id === data.employeeId;
    const hasDocStoreStaff = Boolean(
      docRow?.store_id && identity.memberships?.some((m) => m.store_id === docRow.store_id),
    );
    if (!isSelf && !hasDocStoreStaff && !identity.isPlatformAdmin) {
      throw new Error("Acesso negado: confirmação de leitura restrita ao próprio colaborador.");
    }

    const effectiveEmployeeId = isSelf ? identity.id : data.employeeId;
    const { error } = await db
      .from("company_document_reads")
      .upsert(
        {
          document_id: data.documentId,
          employee_id: effectiveEmployeeId,
          read_at: new Date().toISOString(),
        },
        { onConflict: "document_id,employee_id" },
      );

    if (error) {
      throw new Error(`Erro ao confirmar leitura: ${error.message}`);
    }

    return { success: true };
  });

export const getEmployeeFinancialStatement = createServerFn({ method: "GET" })
  .validator(z.object({ employeeId: z.string().uuid() }))
  .handler(async ({ data: { employeeId } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    // Busca perfil do colaborador
    const { data: member, error: memberErr } = await supabase
      .from("workspace_members")
      .select("profile_id, role, profiles(id, full_name, avatar_url)")
      .eq("store_id", identity.store_id)
      .eq("profile_id", employeeId)
      .single();

    if (memberErr || !member) {
      throw new Error("Colaborador não encontrado nesta loja.");
    }

    // Busca histórico financeiro
    const { data: records, error: recordsErr } = await supabase
      .from("employee_financial_records")
      .select("*")
      .eq("store_id", identity.store_id)
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false });

    if (recordsErr) {
      throw new Error("Erro ao buscar extrato do colaborador: " + recordsErr.message);
    }

    let totalCredits = 0;
    let totalDebits = 0;

    (records || []).forEach((r) => {
      if (r.amount_cents > 0) {
        totalCredits += r.amount_cents;
      } else {
        totalDebits += Math.abs(r.amount_cents);
      }
    });

    return {
      employee: {
        id: member.profile_id,
        name: (member.profiles as any)?.full_name || "Colaborador",
        email: (member.profiles as any)?.email || "",
        avatar_url: (member.profiles as any)?.avatar_url || null,
        role: member.role,
      },
      summary: {
        totalCreditsCents: totalCredits,
        totalDebitsCents: totalDebits,
        netBalanceCents: totalCredits - totalDebits,
      },
      records: records || [],
    };
  });

// ---------------------------------------------------------------------------
// 8. AUDITORIA DE PIN GERENCIAL E AUTORIZAÇÕES (GAP-239)
// ---------------------------------------------------------------------------
export const listEmployeePinAuditLogs = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        limit: z.number().int().min(1).max(100).default(50),
      })
      .default({ limit: 50 })
  )
  .handler(async ({ data: { limit } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const { data: logs, error } = await supabase
      .from("employee_pin_audit_logs")
      .select("id, employee_id, attempt_type, terminal_device_id, details, created_at, profiles:employee_id(full_name, email)")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.warn("[hr.functions] listEmployeePinAuditLogs notice:", error.message);
      return [];
    }

    return (logs || []).map((l: any) => ({
      id: l.id,
      employeeId: l.employee_id,
      employeeName: l.profiles?.full_name || "Colaborador",
      attemptType: l.attempt_type,
      terminalDeviceId: l.terminal_device_id,
      details: l.details,
      createdAt: l.created_at,
    }));
  });

// ---------------------------------------------------------------------------
// 9. COMPLIANCE TRABALHISTA POR IA & MAPA DE RISCO CLT / DP
// ---------------------------------------------------------------------------
export interface LaborComplianceItem {
  id: string;
  category: "vacation" | "aso" | "overtime" | "cash_advances" | "documentation";
  severity: "high" | "medium" | "low";
  employeeName: string;
  employeeId: string;
  description: string;
  legalReference: string;
  actionRecommended: string;
  internalRiskEstimateCents: number;
}

export interface LaborComplianceReport {
  complianceScore: number | null;
  employeesCount: number;
  criticalAlertsCount: number;
  warningsCount: number;
  totalRiskExposureCents: number;
  items: LaborComplianceItem[];
  scannedAt: string;
}

export const analyzeLaborCompliance = createServerFn({ method: "GET" })
  .handler(async (): Promise<LaborComplianceReport> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    // 1. Fetch employees
    const { data: rawEmployees } = await supabase
      .from("employees")
      .select("id, full_name, hire_date, job_title")
      .eq("store_id", identity.store_id);

    const employees = (rawEmployees || []).map((emp: any) => ({
      ...emp,
      admission_date: emp.hire_date || null,
    }));

    // 2. Fetch employee financial records (for advances / vales / off-the-books check)
    const { data: financialRecords } = await supabase
      .from("employee_financial_records")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false });

    // 3. Fetch recent time entries (excessive overtime / missing lunch break check)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString();
    const { data: timeEntries } = await supabase
      .from("employee_time_entries")
      .select("*")
      .eq("store_id", identity.store_id)
      .gte("recorded_at", thirtyDaysAgo);

    const items: LaborComplianceItem[] = [];
    const now = new Date();

    // 4. Check Vacation Liabilities (CLT Art. 134 e 137)
    (employees || []).forEach((emp) => {
      if (emp.admission_date) {
        const admission = new Date(emp.admission_date);
        const monthsWorking = (now.getFullYear() - admission.getFullYear()) * 12 + (now.getMonth() - admission.getMonth());
        if (monthsWorking >= 22) {
          items.push({
            id: `vacation-double-${emp.id}`,
            category: "vacation",
            severity: "high",
            employeeName: emp.full_name,
            employeeId: emp.id,
            description: "Período concessivo de férias vencendo em menos de 60 dias (ou vencido). Risco de pagamento em dobro.",
            legalReference: "CLT Art. 134 e Art. 137",
            actionRecommended: "Programar e homologar aviso de férias imediatamente.",
            internalRiskEstimateCents: 450000,
          });
        } else if (monthsWorking >= 12) {
          items.push({
            id: `vacation-due-${emp.id}`,
            category: "vacation",
            severity: "medium",
            employeeName: emp.full_name,
            employeeId: emp.id,
            description: "Período aquisitivo de férias completado. Abrir período concessivo de 12 meses.",
            legalReference: "CLT Art. 130",
            actionRecommended: "Alinhar calendário de férias com o colaborador.",
            internalRiskEstimateCents: 0,
          });
        }
      }
    });

    // 5. Check Unsettled Cash Advances & Informal Outflows (Vales e adiantamentos)
    const advances = (financialRecords || []).filter((r) => r.type === "advance" || r.type === "adjustment");
    const totalAdvanceExposureCents = advances.reduce((sum, r) => sum + Math.abs(r.amount_cents), 0);

    if (advances.length > 0) {
      items.push({
        id: "cash-advances-exposure",
        category: "cash_advances",
        severity: totalAdvanceExposureCents > 100000 ? "high" : "medium",
        employeeName: "Gestão Interna de Caixa",
        employeeId: "general",
        description: `${advances.length} adiantamentos/vales em dinheiro registrados internamente. Necessário recolhimento de recibos assinados para proteção contra passivo trabalhista.`,
        legalReference: "CLT Art. 462 e Súmula 342 TST",
        actionRecommended: "Emitir e anexar recibos assinados no Dossiê GED de cada colaborador.",
        internalRiskEstimateCents: Math.round(totalAdvanceExposureCents * 0.4),
      });
    }

    // 6. Check Time Clock Irregularities (Intervalo de almoço e sobrejornada)
    const adjustedEntries = (timeEntries || []).filter((e) => e.status === "adjusted");
    if (adjustedEntries.length > 5) {
      items.push({
        id: "time-adjustments-high",
        category: "overtime",
        severity: "medium",
        employeeName: "Vários Colaboradores",
        employeeId: "general",
        description: `Alto volume de ajustes manuais de ponto (${adjustedEntries.length} nos últimos 30 dias). Portaria 671 MTE exige registro fiel e justificativa auditada.`,
        legalReference: "Portaria MTE 671/2021",
        actionRecommended: "Auditar os motivos de ajuste e reforçar o uso do app/terminal biométrico.",
        internalRiskEstimateCents: 150000,
      });
    }

    const criticalCount = items.filter((i) => i.severity === "high").length;
    const warningCount = items.filter((i) => i.severity === "medium").length;
    const totalExposure = items.reduce((sum, i) => sum + i.internalRiskEstimateCents, 0);
    const hasEvaluatedData = employees.length > 0 || (financialRecords?.length || 0) > 0 || (timeEntries?.length || 0) > 0;
    const score = hasEvaluatedData ? Math.max(0, 100 - criticalCount * 25 - warningCount * 10) : null;

    return {
      complianceScore: score,
      employeesCount: employees.length,
      criticalAlertsCount: criticalCount,
      warningsCount: warningCount,
      totalRiskExposureCents: totalExposure,
      items,
      scannedAt: now.toISOString(),
    };
  });


export interface StoreEmployeeDTO {
  id: string;
  store_id: string;
  profile_id?: string | null;
  full_name: string;
  cpf_masked?: string | null;
  email?: string | null;
  phone?: string | null;
  job_title: string;
  employment_type: "clt" | "pj" | "internship" | "apprentice" | "temporary" | "freelancer";
  status: "active" | "on_leave" | "vacation" | "terminated" | "suspended";
  base_salary_cents: number;
  hire_date: string;
  work_schedule?: Record<string, any>;
  metadata?: {
    dependentsCount?: number;
    monthlyHoursDivisor?: number;
    transportVoucherCostCents?: number;
    mealVoucherCopayCents?: number;
    healthPlanCopayCents?: number;
    pisPasep?: string;
    cboCode?: string;
    departmentName?: string;
    pixKey?: string;
    asoValidUntil?: string;
  };
  balanceCents?: number;
}

export const listStoreEmployees = createServerFn({ method: "GET" }).handler(
  async (): Promise<StoreEmployeeDTO[]> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    // 1. Carregar colaboradores cadastrados na tabela employees
    const { data: dbEmployees, error: empErr } = await supabase
      .from("employees")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("full_name", { ascending: true });

    if (empErr) {
      console.warn("[hr.functions] listStoreEmployees error:", empErr.message);
    }

    const employeesList: StoreEmployeeDTO[] = (dbEmployees || []).map((e: any) => ({
      id: e.id,
      store_id: e.store_id,
      profile_id: e.profile_id,
      full_name: e.full_name,
      cpf_masked: e.cpf_masked,
      email: e.email,
      phone: e.phone,
      job_title: e.job_title,
      employment_type: e.employment_type || "clt",
      status: e.status || "active",
      base_salary_cents: e.base_salary_cents || 0,
      hire_date: e.hire_date || new Date().toISOString().split("T")[0],
      work_schedule: e.work_schedule || {},
      metadata: e.metadata || {},
    }));

    // 2. Sincronização resiliente: carregar workspace_members e mesclar quem ainda não tiver ficha
    const { data: members } = await supabase
      .from("workspace_members")
      .select("profile_id, role, profiles(full_name)")
      .eq("store_id", identity.store_id);

    if (members && members.length > 0) {
      for (const m of members) {
        const alreadyExists = employeesList.some(
          (e) => e.profile_id === m.profile_id || (m.profile_id && e.id === m.profile_id),
        );
        if (!alreadyExists) {
          const profile = m.profiles as any;
          employeesList.push({
            id: m.profile_id,
            store_id: identity.store_id,
            profile_id: m.profile_id,
            full_name: profile?.full_name || "Membro de Equipe",
            email: profile?.email || null,
            job_title: m.role || "Colaborador",
            employment_type: "clt",
            status: "active",
            base_salary_cents: 0,
            hire_date: new Date().toISOString().split("T")[0],
            metadata: {},
          });
        }
      }
    }

    return employeesList;
  },
);

export const upsertStoreEmployee = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      profileId: z.string().uuid().optional(),
      fullName: z.string().min(2, "Nome obrigatório"),
      cpfMasked: z.string().optional(),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().optional(),
      jobTitle: z.string().min(2, "Cargo obrigatório"),
      employmentType: z
        .enum(["clt", "pj", "internship", "apprentice", "temporary", "freelancer"])
        .default("clt"),
      status: z.enum(["active", "on_leave", "vacation", "terminated", "suspended"]).default("active"),
      baseSalaryCents: z.number().int().min(0).default(0),
      hireDate: z.string().optional(),
      workSchedule: z.record(z.any()).optional(),
      metadata: z.record(z.any()).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "finance"]);

    const payload: Record<string, any> = {
      store_id: identity.store_id,
      full_name: data.fullName,
      cpf_masked: data.cpfMasked || null,
      email: data.email || null,
      phone: data.phone || null,
      job_title: data.jobTitle,
      employment_type: data.employmentType,
      status: data.status,
      base_salary_cents: data.baseSalaryCents,
      hire_date: data.hireDate || new Date().toISOString().split("T")[0],
      work_schedule: data.workSchedule || { weekly_hours: 44, daily_hours: 8.8 },
      metadata: data.metadata || {},
    };

    if (data.profileId) {
      payload.profile_id = data.profileId;
    } else if (data.email && data.email.trim()) {
      const { data: matchedCustomer } = await supabase
        .from("customers_crm")
        .select("profile_id")
        .eq("store_id", identity.store_id)
        .ilike("email", data.email.trim())
        .not("profile_id", "is", null)
        .maybeSingle();
      if (matchedCustomer?.profile_id) {
        payload.profile_id = matchedCustomer.profile_id;
      }
    } else if (data.email && data.email.trim().includes("@") && ["owner", "admin", "manager"].includes(String(identity.role))) {
      try {
        const { _inviteTeamMember } = await import("./admin-team.functions");
        const titleLower = String(data.jobTitle || "").toLowerCase();
        const inferredRole = titleLower.includes("caixa")
          ? "cashier"
          : titleLower.includes("financ")
            ? "finance"
            : titleLower.includes("gerent")
              ? "manager"
              : titleLower.includes("estoq") || titleLower.includes("expedi")
                ? "stock"
                : titleLower.includes("market") || titleLower.includes("conte")
                  ? "content"
                  : titleLower.includes("suport")
                    ? "support"
                    : "seller";
        const inviteRes = await _inviteTeamMember(
          {
            email: data.email.trim().toLowerCase(),
            fullName: data.fullName.trim(),
            phone: data.phone?.trim() || null,
            role: inferredRole,
          },
          { db: supabase, identity },
        );
        if (inviteRes?.profileId) {
          payload.profile_id = inviteRes.profileId;
        }
      } catch (bridgeErr) {
        console.warn("[hr.functions] Aviso ao sincronizar colaborador com workspace_members:", bridgeErr);
      }
    }

    let savedEmployee;
    if (data.id) {
      const { data: updated, error } = await supabase
        .from("employees")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select()
        .single();

      if (error) throw new Error("Erro ao atualizar colaborador: " + error.message);
      savedEmployee = updated;
    } else {
      const { data: inserted, error } = await supabase
        .from("employees")
        .insert(payload)
        .select()
        .single();

      if (error) throw new Error("Erro ao cadastrar colaborador: " + error.message);
      savedEmployee = inserted;
    }

    return { status: "success", employee: savedEmployee };
  });

export const closePayrollAndPostToPayables = createServerFn({ method: "POST" })
  .validator(
    z.object({
      referencePeriod: z.string().regex(/^[0-9]{4}-[0-9]{2}$/, "Formato deve ser YYYY-MM"),
      paymentDate: z.string().optional(),
      payslips: z.array(
        z.object({
          employeeId: z.string().uuid(),
          grossSalaryCents: z.number().int().min(0),
          netSalaryCents: z.number().int().min(0),
          inssDiscountCents: z.number().int().min(0).default(0),
          irrfDiscountCents: z.number().int().min(0).default(0),
          fgtsProvisionCents: z.number().int().min(0).default(0),
          transportVoucherDiscountCents: z.number().int().min(0).default(0),
          mealVoucherDiscountCents: z.number().int().min(0).default(0),
          otherDiscountsCents: z.number().int().min(0).default(0),
          bonusAdditionsCents: z.number().int().min(0).default(0),
          overtimePayCents: z.number().int().min(0).default(0),
          salaryBreakdown: z.array(z.any()).default([]),
        }),
      ),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "finance"]);

    let totalGrossCents = 0;
    let totalNetCents = 0;
    let totalINSSCents = 0;
    let totalFGTSCents = 0;

    // 1. Gravar/Emitir todos os holerites da competência
    for (const item of data.payslips) {
      totalGrossCents += item.grossSalaryCents;
      totalNetCents += item.netSalaryCents;
      totalINSSCents += item.inssDiscountCents;
      totalFGTSCents += item.fgtsProvisionCents;

      const { error: payslipErr } = await supabase.from("employee_payslips").upsert(
        {
          store_id: identity.store_id,
          employee_id: item.employeeId,
          reference_period: data.referencePeriod,
          gross_salary_cents: item.grossSalaryCents,
          net_salary_cents: item.netSalaryCents,
          inss_discount_cents: item.inssDiscountCents,
          irrf_discount_cents: item.irrfDiscountCents,
          fgts_provision_cents: item.fgtsProvisionCents,
          transport_voucher_discount_cents: item.transportVoucherDiscountCents,
          meal_voucher_discount_cents: item.mealVoucherDiscountCents,
          other_discounts_cents: item.otherDiscountsCents,
          bonus_additions_cents: item.bonusAdditionsCents,
          overtime_pay_cents: item.overtimePayCents,
          salary_breakdown: item.salaryBreakdown,
          payment_date: data.paymentDate || new Date().toISOString().split("T")[0],
          status: "issued",
        },
        { onConflict: "employee_id, reference_period" },
      );
      if (payslipErr) {
        throw new Error(`Falha ao persistir holerite do colaborador ${item.employeeId}: ${payslipErr.message}`);
      }
    }

    // 2. Bilateralidade com Financeiro CLT: Cria despesa e título exclusivamente da Folha Oficial
    //    (Premiações/Comissões de Turismo apuradas por desempenho comercial NÃO entram aqui para preservar a separação contábil).
    if (totalNetCents > 0) {
      const today = new Date().toISOString().split("T")[0];
      const refDate = data.paymentDate || today;
      const payrollMarker = `[payroll:${data.referencePeriod}]`;
      const desc = `Folha Oficial CLT - Competência ${data.referencePeriod} (${data.payslips.length} colaboradores) ${payrollMarker}`;

      const [{ data: existingTx }, { data: existingObl }] = await Promise.all([
        supabase
          .from("financial_transactions")
          .select("id")
          .eq("store_id", identity.store_id)
          .ilike("description", `%${payrollMarker}%`)
          .limit(1)
          .maybeSingle(),
        supabase
          .from("financial_obligations")
          .select("id")
          .eq("store_id", identity.store_id)
          .ilike("title", `%${payrollMarker}%`)
          .limit(1)
          .maybeSingle(),
      ]);

      if (!existingTx?.id) {
        const { error: payrollTxErr } = await supabase.from("financial_transactions").insert({
          store_id: identity.store_id,
          type: "expense_other",
          amount_cents: -totalNetCents,
          category: "folha_pagamento",
          description: desc,
          reference_date: refDate,
          created_by: identity.id,
        });
        if (payrollTxErr) {
          throw new Error(`Folha gravada, mas falhou ao lançar despesa no DRE: ${payrollTxErr.message}`);
        }
      }

      if (!existingObl?.id) {
        const { error: payrollOblErr } = await supabase.from("financial_obligations").insert({
          store_id: identity.store_id,
          title: desc,
          category: "payroll",
          supplier_name: "Folha Oficial de Colaboradores",
          amount_cents: totalNetCents,
          due_date: refDate,
          status: "pending",
          notes: `Folha CLT competência ${data.referencePeriod}. Premiações variáveis externas tramitam em recibos próprios.`,
          source_type: "payroll",
          off_payroll: false,
          created_by: identity.id,
        });
        if (payrollOblErr) {
          throw new Error(`Folha gravada, mas falhou ao gerar conta a pagar da folha: ${payrollOblErr.message}`);
        }
      }
    }

    return {
      status: "success",
      referencePeriod: data.referencePeriod,
      totalNetCents,
      totalGrossCents,
      totalINSSCents,
      totalFGTSCents,
      count: data.payslips.length,
    };
  });

export const upsertEmployeeDossier = createServerFn({ method: "POST" })
  .validator(
    z.object({
      employeeId: z.string().uuid(),
      medicalExams: z.array(
        z.object({
          id: z.string().optional(),
          type: z.enum(["admissional", "periodico", "demissional", "retorno_ao_trabalho", "mudanca_funcao"]),
          examDate: z.string(),
          validUntil: z.string(),
          clinicName: z.string().optional(),
          doctorCrm: z.string().optional(),
          status: z.enum(["apt", "inapt", "apt_with_restrictions"]).default("apt"),
          documentUrl: z.string().optional(),
        })
      ).optional(),
      documents: z.array(
        z.object({
          id: z.string().optional(),
          category: z.enum(["rg_cpf", "ctps", "residence", "contract", "medical_leave", "aso", "other"]),
          title: z.string(),
          fileUrl: z.string(),
          uploadedAt: z.string().optional(),
          notes: z.string().optional(),
        })
      ).optional(),
      defaultBenefits: z.object({
        vtEnabled: z.boolean().default(false),
        vtMonthlyCents: z.number().int().min(0).default(0),
        vrEnabled: z.boolean().default(false),
        vrDailyCents: z.number().int().min(0).default(0),
        healthPlanEnabled: z.boolean().default(false),
        healthPlanCents: z.number().int().min(0).default(0),
        otherDiscountsCents: z.number().int().min(0).default(0),
      }).optional(),
      posPermissions: z.object({
        canOpenDrawer: z.boolean().default(true),
        canVoidItemWithoutPin: z.boolean().default(false),
        canGiveDiscountWithoutPin: z.boolean().default(false),
        maxDiscountPct: z.number().default(5),
        canRefund: z.boolean().default(false),
        canSangriaSuprimento: z.boolean().default(false),
      }).optional(),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "finance", "manager"]);

    const { data: emp, error: getErr } = await supabase
      .from("employees")
      .select("id, metadata")
      .eq("id", data.employeeId)
      .eq("store_id", identity.store_id)
      .single();

    if (getErr || !emp) throw new Error("Colaborador não encontrado.");

    const currentMeta = (emp.metadata || {}) as Record<string, any>;
    const updatedMeta = {
      ...currentMeta,
      ...(data.medicalExams !== undefined ? { medical_exams: data.medicalExams } : {}),
      ...(data.documents !== undefined ? { documents: data.documents } : {}),
      ...(data.defaultBenefits !== undefined ? { default_benefits: data.defaultBenefits } : {}),
      ...(data.posPermissions !== undefined ? { pos_permissions: data.posPermissions } : {}),
      updated_at: new Date().toISOString(),
    };

    const { error: updateErr } = await supabase
      .from("employees")
      .update({
        metadata: updatedMeta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.employeeId)
      .eq("store_id", identity.store_id);

    if (updateErr) throw new Error("Erro ao atualizar prontuário: " + updateErr.message);

    return { status: "success", employeeId: data.employeeId, metadata: updatedMeta };
  });

export const batchUpdateDepartmentBenefits = createServerFn({ method: "POST" })
  .validator(
    z.object({
      departmentId: z.string().optional(),
      departmentName: z.string().optional(),
      benefits: z.object({
        vtEnabled: z.boolean().optional(),
        vtMonthlyCents: z.number().int().min(0).optional(),
        vrEnabled: z.boolean().optional(),
        vrDailyCents: z.number().int().min(0).optional(),
        healthPlanEnabled: z.boolean().optional(),
        healthPlanCents: z.number().int().min(0).optional(),
      }),
      salaryAdjustmentPercent: z.number().optional(),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "finance"]);

    let query = supabase
      .from("employees")
      .select("id, base_salary_cents, metadata")
      .eq("store_id", identity.store_id)
      .eq("status", "active");

    if (data.departmentId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.departmentId)) {
      query = query.eq("department_id", data.departmentId);
    }

    const { data: emps, error: listErr } = await query;

    if (listErr) throw new Error("Erro ao listar colaboradores do setor: " + listErr.message);

    const targetDept = data.departmentName?.toLowerCase();
    const candidateEmps = targetDept
      ? (emps || []).filter((e: any) => (e.metadata?.departmentName || "Operações").toLowerCase() === targetDept)
      : (emps || []);

    if (candidateEmps.length === 0) return { status: "success", updatedCount: 0 };

    let count = 0;
    for (const emp of candidateEmps) {
      const meta = (emp.metadata || {}) as Record<string, any>;
      const existingBenefits = meta.default_benefits || {};
      const updatedBenefits = {
        ...existingBenefits,
        ...(data.benefits.vtEnabled !== undefined ? { vtEnabled: data.benefits.vtEnabled } : {}),
        ...(data.benefits.vtMonthlyCents !== undefined ? { vtMonthlyCents: data.benefits.vtMonthlyCents } : {}),
        ...(data.benefits.vrEnabled !== undefined ? { vrEnabled: data.benefits.vrEnabled } : {}),
        ...(data.benefits.vrDailyCents !== undefined ? { vrDailyCents: data.benefits.vrDailyCents } : {}),
        ...(data.benefits.healthPlanEnabled !== undefined ? { healthPlanEnabled: data.benefits.healthPlanEnabled } : {}),
        ...(data.benefits.healthPlanCents !== undefined ? { healthPlanCents: data.benefits.healthPlanCents } : {}),
      };

      let newBaseSalary = emp.base_salary_cents;
      if (data.salaryAdjustmentPercent && data.salaryAdjustmentPercent !== 0) {
        newBaseSalary = Math.round(emp.base_salary_cents * (1 + data.salaryAdjustmentPercent / 100));
      }

      await supabase
        .from("employees")
        .update({
          base_salary_cents: newBaseSalary,
          metadata: {
            ...meta,
            default_benefits: updatedBenefits,
            last_batch_update: new Date().toISOString(),
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", emp.id);

      count++;
    }

    return { status: "success", updatedCount: count };
  });

export interface HRDashboardMetricsDTO {
  totalEmployees: number;
  activeCount: number;
  vacationCount: number;
  leaveCount: number;
  terminatedCount: number;
  totalPayrollBaseCents: number;
  todayClock: {
    clockedIn: number;
    atLunch: number;
    clockedOut: number;
    absent: number;
  };
  alerts: {
    expiringAsoCount: number;
    pendingCertificatesCount: number;
    expiringContractsCount: number;
  };
  departmentHeadcount: Array<{ name: string; count: number }>;
}

export interface StoreDepartmentItemDTO {
  id: string;
  store_id: string;
  name: string;
  slug: string;
  description: string | null;
  assigned_agent_ids: string[];
  employee_count: number;
  is_active: boolean;
  manager_id?: string | null;
  manager_name?: string | null;
}

/**
 * Resumo consolidado de métricas do Cockpit 360° do RH/DP
 */
export const getStoreHRDashboardMetrics = createServerFn({ method: "GET" }).handler(
  async (): Promise<HRDashboardMetricsDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    // 1. Colaboradores
    const { data: dbEmployees } = await supabase
      .from("employees")
      .select("*")
      .eq("store_id", identity.store_id);

    const employees = dbEmployees || [];
    const activeCount = employees.filter((e: any) => (e.status || "active") === "active").length;
    const vacationCount = employees.filter((e: any) => e.status === "vacation").length;
    const leaveCount = employees.filter((e: any) => e.status === "on_leave" || e.status === "suspended").length;
    const terminatedCount = employees.filter((e: any) => e.status === "terminated").length;
    const totalPayrollBaseCents = employees
      .filter((e: any) => (e.status || "active") === "active")
      .reduce((sum: number, e: any) => sum + (e.base_salary_cents || 0), 0);

    // Contagem por departamento
    const deptMap: Record<string, number> = {};
    for (const emp of employees) {
      if ((emp.status || "active") !== "terminated") {
        const dName = emp.metadata?.departmentName || emp.metadata?.department || "Operações";
        deptMap[dName] = (deptMap[dName] || 0) + 1;
      }
    }
    const departmentHeadcount = Object.entries(deptMap).map(([name, count]) => ({ name, count }));

    // 2. Ponto de hoje (registros da data atual)
    const todayStr = new Date().toISOString().split("T")[0];
    const { data: todayEntries } = await supabase
      .from("employee_time_entries")
      .select("id, employee_id, entry_type, recorded_at")
      .eq("store_id", identity.store_id)
      .gte("recorded_at", `${todayStr}T00:00:00Z`)
      .lte("recorded_at", `${todayStr}T23:59:59Z`);

    const clockedEmployees = new Set((todayEntries || []).map((e: any) => e.employee_id));
    let atLunch = 0;
    let clockedOut = 0;

    // Analisa última batida de cada colaborador hoje
    const lastEntryByEmployee: Record<string, string> = {};
    for (const ent of todayEntries || []) {
      const prev = lastEntryByEmployee[ent.employee_id];
      if (!prev || new Date(ent.recorded_at) > new Date(prev)) {
        lastEntryByEmployee[ent.employee_id] = ent.entry_type;
      }
    }
    for (const lastType of Object.values(lastEntryByEmployee)) {
      if (lastType === "lunch_out") atLunch++;
      if (lastType === "clock_out") clockedOut++;
    }

    const clockedIn = clockedEmployees.size - atLunch - clockedOut;
    const absent = Math.max(0, activeCount - clockedEmployees.size);

    // 3. Alertas de documentos (ASO vencendo em < 30 dias ou expirado)
    let expiringAsoCount = 0;
    const nowMs = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    for (const emp of employees) {
      const asoRecords = Array.isArray(emp.metadata?.aso_records) ? emp.metadata.aso_records : [];
      for (const aso of asoRecords) {
        if (aso.validUntil) {
          const validMs = new Date(aso.validUntil).getTime();
          if (validMs - nowMs < thirtyDaysMs) {
            expiringAsoCount++;
            break;
          }
        }
      }
    }

    // 4. Atestados médicos / afastamentos pendentes (employee_requests)
    const { count: pendingCertificatesCount } = await supabase
      .from("employee_requests")
      .select("id", { count: "exact", head: true })
      .eq("store_id", identity.store_id)
      .eq("request_type", "leave_absence")
      .eq("status", "pending");

    return {
      totalEmployees: employees.length,
      activeCount,
      vacationCount,
      leaveCount,
      terminatedCount,
      totalPayrollBaseCents,
      todayClock: {
        clockedIn: Math.max(0, clockedIn),
        atLunch,
        clockedOut,
        absent,
      },
      alerts: {
        expiringAsoCount,
        pendingCertificatesCount: pendingCertificatesCount || 0,
        expiringContractsCount: 0,
      },
      departmentHeadcount,
    };
  },
);

/**
 * Lista todos os departamentos/setores da loja enriquecidos com contagem de funcionários
 */
export const listStoreDepartments = createServerFn({ method: "GET" }).handler(
  async (): Promise<StoreDepartmentItemDTO[]> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance", "seller", "support"]);

    const { data: rawDepts, error } = await supabase
      .from("chat_departments")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("name", { ascending: true });

    if (error) {
      console.warn("[hr.functions] listStoreDepartments error:", error.message);
    }

    let depts = rawDepts || [];

    // Se a loja não possuir departamentos, semeia os setores padrão universais
    if (depts.length === 0) {
      const defaultPresets = [
        { name: "Comercial / Vendas", slug: "comercial", description: "Prospecção, negociação e fechamento de clientes" },
        { name: "Atendimento & SAC", slug: "atendimento", description: "Suporte ao cliente e canais WhatsApp" },
        { name: "Financeiro & Contábil", slug: "financeiro", description: "Faturamento, tesouraria, contas a pagar e receber" },
        { name: "Operações & Produção", slug: "operacoes", description: "Execução operacional, serviços e logística" },
        { name: "Recursos Humanos & DP", slug: "rh-dp", description: "Gente, gestão de talentos, ponto e benefícios" },
        { name: "Marketing & Comunicação", slug: "marketing", description: "Campanhas, tráfego pago e mídias sociais" },
      ];

      const toInsert = defaultPresets.map((d) => ({
        store_id: identity.store_id,
        name: d.name,
        slug: d.slug,
        description: d.description,
        assigned_agent_ids: [],
        is_active: true,
      }));

      const { data: seeded } = await supabase
        .from("chat_departments")
        .upsert(toInsert, { onConflict: "store_id,slug" })
        .select("*");

      if (seeded) depts = seeded;
    }

    // Contagem de colaboradores associados a cada departamento
    const { data: emps } = await supabase
      .from("employees")
      .select("id, metadata, status")
      .eq("store_id", identity.store_id);

    const activeEmps = (emps || []).filter((e: any) => (e.status || "active") !== "terminated");

    return depts.map((d: any) => {
      const matchCount = activeEmps.filter((e: any) => {
        const dName = e.metadata?.departmentName || e.metadata?.department;
        const dId = e.metadata?.departmentId;
        return dId === d.id || (dName && dName.toLowerCase() === d.name.toLowerCase());
      }).length;

      return {
        id: d.id,
        store_id: d.store_id,
        name: d.name,
        slug: d.slug,
        description: d.description || null,
        assigned_agent_ids: Array.isArray(d.assigned_agent_ids) ? d.assigned_agent_ids : [],
        employee_count: matchCount,
        is_active: d.is_active !== false,
      };
    });
  },
);

export const saveEmployeeFullProfileSchema = z.object({
  id: z.string().uuid().optional(),
  profileId: z.string().uuid().optional().nullable(),
  fullName: z.string().min(2, "Nome obrigatório"),
  cpfMasked: z.string().optional().nullable(),
  rg: z.string().optional().nullable(),
  pis: z.string().optional().nullable(),
  ctps: z.string().optional().nullable(),
  birthDate: z.string().optional().nullable(),
  email: z.string().email("E-mail inválido").optional().or(z.literal("")).nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  jobTitle: z.string().min(2, "Cargo obrigatório"),
  employmentType: z
    .enum(["clt", "pj", "internship", "apprentice", "temporary", "freelancer", "partner"])
    .default("clt"),
  status: z.enum(["active", "on_leave", "vacation", "terminated", "suspended"]).default("active"),
  baseSalaryCents: z.number().int().min(0, "Salário base não pode ser negativo").default(0),
  hireDate: z.string().optional().nullable(),
  terminationDate: z.string().optional().nullable(),
  departmentId: z.string().optional().nullable(),
  departmentName: z.string().optional().nullable(),
  managerProfileId: z.string().optional().nullable(),
  bankInfo: z
    .object({
      bankName: z.string().optional(),
      agency: z.string().optional(),
      account: z.string().optional(),
      accountType: z.string().optional(),
      pixKey: z.string().optional(),
      pixKeyType: z.string().optional(),
    })
    .optional(),
  commercial: z
    .object({
      isSeller: z.boolean().default(false),
      commissionPct: z.number().min(0).max(100).default(0),
      monthlyGoalCents: z.number().min(0).default(0),
      whatsappInstanceId: z.string().optional().nullable(),
      assignedCustomerIds: z.array(z.string()).default([]),
    })
    .optional(),
  workSchedule: z.record(z.any()).optional(),
  defaultBenefits: z.record(z.any()).optional(),
  pinCode: z.string().optional().nullable(),
  asoRecords: z.array(z.any()).optional(),
  documents: z.array(z.any()).optional(),
  nicheData: z.record(z.any()).optional(),
});

export type SaveEmployeeFullProfilePayload = z.infer<typeof saveEmployeeFullProfileSchema>;

/**
 * Salva ou atualiza a ficha 360° completa do colaborador
 */
export const saveEmployeeFullProfile = createServerFn({ method: "POST" })
  .validator(saveEmployeeFullProfileSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "finance", "manager"]);

    const metadata: Record<string, any> = {
      rg: data.rg || null,
      pis: data.pis || null,
      ctps: data.ctps || null,
      birth_date: data.birthDate || null,
      address: data.address || null,
      termination_date: data.terminationDate || null,
      departmentId: data.departmentId || null,
      departmentName: data.departmentName || null,
      manager_profile_id: data.managerProfileId || null,
      bank_info: data.bankInfo || {},
      commercial: data.commercial || {},
      default_benefits: data.defaultBenefits || {},
      pin_code: data.pinCode || null,
      aso_records: data.asoRecords || [],
      documents: data.documents || [],
      niche_data: data.nicheData || {},
      last_updated_by: identity.id,
      last_updated_at: new Date().toISOString(),
    };

    const payload: Record<string, any> = {
      store_id: identity.store_id,
      full_name: data.fullName,
      cpf_masked: data.cpfMasked || null,
      email: data.email || null,
      phone: data.phone || null,
      job_title: data.jobTitle,
      employment_type: data.employmentType === "partner" ? "pj" : data.employmentType,
      status: data.status,
      base_salary_cents: data.baseSalaryCents,
      hire_date: data.hireDate || new Date().toISOString().split("T")[0],
      work_schedule: data.workSchedule || { weekly_hours: 44, daily_hours: 8.8 },
      metadata,
      updated_at: new Date().toISOString(),
    };

    if (data.profileId) {
      payload.profile_id = data.profileId;
    } else if (data.email && data.email.trim()) {
      const { data: matchedCustomer } = await supabase
        .from("customers_crm")
        .select("profile_id")
        .eq("store_id", identity.store_id)
        .ilike("email", data.email.trim())
        .not("profile_id", "is", null)
        .maybeSingle();
      if (matchedCustomer?.profile_id) {
        payload.profile_id = matchedCustomer.profile_id;
      }
    }

    let savedEmployeeId = data.id;

    if (data.id) {
      const { error: updErr } = await supabase
        .from("employees")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id);

      if (updErr) {
        throw new Error("Erro ao atualizar ficha do colaborador: " + updErr.message);
      }
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from("employees")
        .insert(payload)
        .select("id")
        .single();

      if (insErr) {
        throw new Error("Erro ao cadastrar colaborador: " + insErr.message);
      }
      savedEmployeeId = inserted.id;
    }

    // Se o colaborador tiver perfil comercial de vendedor com clientes vinculados, propaga para os leads/clientes
    const effectiveProfileId = payload.profile_id || data.profileId || null;
    if (data.commercial?.assignedCustomerIds && data.commercial.assignedCustomerIds.length > 0 && effectiveProfileId) {
      try {
        await supabase
          .from("customers_crm")
          .update({ assigned_to: effectiveProfileId, updated_at: new Date().toISOString() })
          .in("id", data.commercial.assignedCustomerIds)
          .eq("store_id", identity.store_id);
      } catch (custErr) {
        console.warn("[saveEmployeeFullProfile] Erro ao sincronizar carteira de clientes:", custErr);
      }
    }

    // Sincronizar meta e regra comercial do RH com as tabelas SSOT (agency_agent_commission_profiles e agency_goal_targets)
    if (effectiveProfileId && data.commercial?.isSeller) {
      try {
        const nowIso = new Date().toISOString();
        const currentCompMonth = `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}`;

        if (data.commercial.commissionPct != null) {
          const { data: existingRule } = await supabase
            .from("agency_agent_commission_profiles")
            .select("id")
            .eq("store_id", identity.store_id)
            .eq("profile_id", effectiveProfileId)
            .maybeSingle();

          await supabase.from("agency_agent_commission_profiles").upsert({
            ...(existingRule?.id ? { id: existingRule.id } : {}),
            store_id: identity.store_id,
            profile_id: effectiveProfileId,
            user_id: effectiveProfileId,
            employee_id: savedEmployeeId || null,
            agent_identifier: effectiveProfileId,
            agent_name: data.fullName,
            base_commission_pct: Number(data.commercial.commissionPct) || 0,
            updated_at: nowIso,
          });
        }

        if (data.commercial.monthlyGoalCents != null && Number(data.commercial.monthlyGoalCents) > 0) {
          await supabase
            .from("agency_goal_targets")
            .delete()
            .eq("store_id", identity.store_id)
            .eq("competence_month", currentCompMonth)
            .eq("target_scope", "agent")
            .eq("agent_profile_id", effectiveProfileId);

          await supabase.from("agency_goal_targets").insert({
            store_id: identity.store_id,
            competence_month: currentCompMonth,
            target_scope: "agent",
            agent_profile_id: effectiveProfileId,
            gross_goal_cents: Math.max(0, Math.round(Number(data.commercial.monthlyGoalCents) || 0)),
            created_by: identity.id,
            updated_at: nowIso,
          });
        }
      } catch (syncErr) {
        console.warn("[saveEmployeeFullProfile] Aviso ao sincronizar regra/meta SSOT:", syncErr);
      }
    }

    await logAuditAction(
      identity,
      data.id ? "EMPLOYEE_UPDATED" : "EMPLOYEE_CREATED",
      "employees",
      savedEmployeeId,
      { fullName: data.fullName, jobTitle: data.jobTitle, storeId: identity.store_id }
    ).catch(() => null);

    return { status: "success", employeeId: savedEmployeeId };
  });
