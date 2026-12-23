import { describe, it, expect } from "vitest";
import {
  classifyCustomerRecord,
  isQualifiedCustomerRecord,
  isSyntheticCustomerName,
  getRelationshipTypeLabelPt,
  isMissingColumnError,
} from "@/lib/crm/customer-qualification";

describe("CRM Customer Qualification SSOT (Anti-Poluição Dashboard & Carteira)", () => {
  it("exclui registros deletados (deleted_at) e mesclados (status=merged / archived)", () => {
    const mergedLid = classifyCustomerRecord({
      id: "c-merged",
      full_name: "554999991111@lid",
      status: "merged",
      deleted_at: "2026-12-20T10:00:00Z",
      channel: "whatsapp",
    });
    expect(mergedLid.isQualifiedCustomer).toBe(false);
    expect(mergedLid.isExcluded).toBe(true);

    const softDeleted = classifyCustomerRecord({
      id: "c-del",
      full_name: "João Silva",
      status: "active",
      deleted_at: "2026-12-20T10:00:00Z",
      relationship_type: "customer",
    });
    expect(softDeleted.isQualifiedCustomer).toBe(false);
    expect(softDeleted.isExcluded).toBe(true);
  });

  it("NÃO conta contatos automáticos de WhatsApp/Instagram sem venda nem cadastro manual como clientes", () => {
    const whatsappAutoContacts = [
      {
        id: "w-1",
        full_name: "554999998888",
        channel: "whatsapp",
        status: "active",
        rfv_stage: "lead",
        total_orders: 0,
        total_spent_cents: 0,
      },
      {
        id: "w-2",
        full_name: "Maria Atendimento",
        channel: "whatsapp",
        status: "active",
        rfv_stage: "unknown",
        tags: ["contato", "atendimento"],
        total_orders: 0,
      },
      {
        id: "w-3",
        full_name: "Contato Instagram",
        channel: "instagram",
        status: "active",
        total_orders: 0,
      },
      {
        id: "w-4",
        full_name: "1203630001@lid",
        channel: "whatsapp",
        status: "active",
      },
    ];

    const qualifiedCount = whatsappAutoContacts.filter((row) => isQualifiedCustomerRecord(row)).length;
    expect(qualifiedCount).toBe(0);
    expect(classifyCustomerRecord(whatsappAutoContacts[0]).relationshipType).toBe("contact");
    expect(classifyCustomerRecord(whatsappAutoContacts[1]).relationshipType).toBe("contact");
    expect(classifyCustomerRecord(whatsappAutoContacts[2]).relationshipType).toBe("contact");
    expect(classifyCustomerRecord(whatsappAutoContacts[3]).relationshipType).toBe("contact");
  });

  it("NÃO conta leads frios/não convertidos do funil como clientes na carteira", () => {
    const coldLead = classifyCustomerRecord({
      id: "l-1",
      full_name: "Carlos Interessado",
      channel: "whatsapp",
      status: "active",
      rfv_stage: "lead",
      lifetime_lead_count: 1,
      tags: ["lead", "comercial"],
      notes: 'Contato criado a partir da oportunidade "Cotação Disney"',
      total_orders: 0,
      total_spent_cents: 0,
    });
    expect(coldLead.relationshipType).toBe("lead");
    expect(coldLead.isQualifiedCustomer).toBe(false);

    const explicitLead = classifyCustomerRecord({
      id: "l-2",
      full_name: "Ana Prospecto",
      relationship_type: "lead",
      status: "active",
      total_orders: 0,
    });
    expect(explicitLead.relationshipType).toBe("lead");
    expect(explicitLead.isQualifiedCustomer).toBe(false);
  });

  it("CONTA como cliente real quando há compra, viagem, proposta aprovada, CPF/CNPJ, origem manual ou promotion", () => {
    expect(
      isQualifiedCustomerRecord({
        id: "ok-1",
        full_name: "Eduardo Ramos",
        channel: "whatsapp",
        total_orders: 1,
        total_spent_cents: 450000,
      }),
    ).toBe(true);

    expect(
      isQualifiedCustomerRecord({
        id: "ok-2",
        full_name: "Mariana Viajante",
        channel: "whatsapp",
        rfv_stage: "first_purchase",
      }),
    ).toBe(true);

    expect(
      isQualifiedCustomerRecord({
        id: "ok-3",
        full_name: "Pedro Cadastrado",
        channel: "whatsapp",
        custom_fields: { customer_origin: "manual" },
      }),
    ).toBe(true);

    expect(
      isQualifiedCustomerRecord({
        id: "ok-4",
        full_name: "Fernanda CPF",
        channel: "whatsapp",
        document: "123.456.789-00",
      }),
    ).toBe(true);

    expect(
      isQualifiedCustomerRecord({
        id: "ok-5",
        full_name: "Luciana Promovida",
        relationship_type: "customer",
        channel: "whatsapp",
      }),
    ).toBe(true);

    expect(
      isQualifiedCustomerRecord({
        id: "ok-6",
        full_name: "Cliente Balcão",
        channel: "direct",
        status: "active",
      }),
    ).toBe(true);
  });

  it("respeita reclassificação explícita como non_client quando não há compras", () => {
    const supplier = classifyCustomerRecord({
      id: "nc-1",
      full_name: "Operadora Fornecedora",
      relationship_type: "non_client",
      rfv_stage: "non_client",
      channel: "whatsapp",
      total_orders: 0,
    });
    expect(supplier.relationshipType).toBe("non_client");
    expect(supplier.isQualifiedCustomer).toBe(false);
  });

  it("detecta nomes sintéticos de WhatsApp e erros de coluna ausente pré-migração", () => {
    expect(isSyntheticCustomerName("+55 49 99999-8888")).toBe(true);
    expect(isSyntheticCustomerName("1234567890@lid")).toBe(true);
    expect(isSyntheticCustomerName("Contato")).toBe(true);
    expect(isSyntheticCustomerName("Eduardo Antônio Ramos")).toBe(false);

    expect(getRelationshipTypeLabelPt("customer")).toBe("Cliente");
    expect(getRelationshipTypeLabelPt("contact")).toBe("Contato Chat");

    expect(
      isMissingColumnError(
        { code: "42703", message: 'column customers_crm.relationship_type does not exist' },
        "relationship_type",
      ),
    ).toBe(true);
    expect(
      isMissingColumnError(
        { code: "PGRST204", message: "Could not find the 'relationship_type' column of 'customers_crm' in the schema cache" },
        "relationship_type",
      ),
    ).toBe(true);
  });
});
