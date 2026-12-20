-- ========================================================================================
-- MIGRAÇÃO: ESCOPO POR FAMÍLIA / QUARTO, PAPÉIS DE VIAJANTE & VÍNCULO DE CRIANÇAS/PETS
-- ========================================================================================

ALTER TABLE public.trip_passengers
  ADD COLUMN IF NOT EXISTS room_number integer,
  ADD COLUMN IF NOT EXISTS family_group text,
  ADD COLUMN IF NOT EXISTS traveler_role text DEFAULT 'acompanhante',
  ADD COLUMN IF NOT EXISTS guardian_name text;

CREATE INDEX IF NOT EXISTS idx_trip_passengers_trip_room
  ON public.trip_passengers(trip_id, room_number);
