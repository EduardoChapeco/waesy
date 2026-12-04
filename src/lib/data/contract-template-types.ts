/**
 * contract-template-types.ts — Tipos neutros de minutas contratuais (quebra ciclo de imports).
 */

export interface ContractClause {
  order: number;
  title: string;
  content: string;
  is_mandatory: boolean;
}

export interface ContractVariableDefinition {
  key: string;
  label: string;
  type: "text" | "number" | "currency" | "date" | "document" | "select";
  default_value?: string;
  options?: string[];
}

export interface ContractTemplateDefinition {
  id: string;
  title: string;
  category: string;
  summary: string;
  legal_framework: string;
  variables_schema: ContractVariableDefinition[];
  clauses: ContractClause[];
}
