-- Supabase stellt das Schema "public" über die Data API (PostgREST/GraphQL) bereit.
-- Die App nutzt diese API nicht: Sie spricht über Prisma direkt mit Postgres, als
-- Eigentümer der Tabellen, für den RLS nicht greift. Deshalb sperren wir die API für
-- "anon" und "authenticated" vollständig, statt Regeln pro Haushalt nachzubauen.
--
-- Hintergrund: RLS wurde früher nur von Hand im Dashboard eingeschaltet, mit Regeln
-- "authenticated darf alles". Die Konten-Tabellen (ADR-0006) kamen per Migration ohne
-- RLS dazu und waren mit dem öffentlichen anon-Key les- und schreibbar.
--
-- Lokal (Docker-Postgres ohne Supabase-Rollen) und in der Shadow-DB von
-- `prisma migrate dev` gibt es "anon"/"authenticated" nicht; dann tut der
-- rollenabhängige Teil nichts.

DO $$
DECLARE
  t record;
  p record;
BEGIN
  -- RLS auf jeder Tabelle in public. Ohne Regeln heißt das: kein Zugriff außer für
  -- Eigentümer und Rollen mit BYPASSRLS (postgres, service_role).
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;

  -- Die von Hand angelegten "alles erlaubt"-Regeln entfernen: Jeder mit einem
  -- Supabase-Auth-Login hätte sonst Zugriff auf die Daten aller Haushalte.
  FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    -- Zweite Schicht neben RLS: ohne Rechte kommt die API gar nicht erst an die Tabellen.
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

    -- Supabase vergibt diese Rechte per Default Privileges automatisch an jede neue
    -- Tabelle. Migrationen legen Tabellen als current_user an, daher hier abschalten,
    -- damit künftige Tabellen nicht wieder offen sind.
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated', current_user);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated', current_user);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated', current_user);
  END IF;
END
$$;
