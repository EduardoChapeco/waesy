-- Adiciona entidades de serviço separadas (tickets, insurances, car_rentals, bus_segments) em public.travel_proposals
-- e corrige o schema drift de policies_config, advisor_knowledge_docs e card_surface_style em public.proposal_web_pages.

ALTER TABLE public.travel_proposals
  ADD COLUMN IF NOT EXISTS tickets jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS insurances jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS car_rentals jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS bus_segments jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.proposal_web_pages
  ADD COLUMN IF NOT EXISTS policies_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS advisor_knowledge_docs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS card_surface_style text NOT NULL DEFAULT 'clean';

NOTIFY pgrst, 'reload schema';
