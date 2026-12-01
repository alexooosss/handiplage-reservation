-- Lot 3 (complément) : bilan mensuel aux responsables, le 1er de chaque mois vers 8 h–9 h (heure d'Antibes).
-- Il passe par l'API Brevo et par le SMTP Brevo : les deux clés servent chaque mois et ne sont jamais
-- désactivées faute d'utilisation (Brevo désactive une clé inutilisée pendant 90 jours).
-- À exécuter après migration-lot3.sql. Peut être relancé sans risque.

SELECT cron.unschedule('handiplage-bilan') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'handiplage-bilan');
SELECT cron.schedule('handiplage-bilan', '0 7 1 * *', $$
  SELECT net.http_post(
    url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
      'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
    body := '{"action":"bilan"}'::jsonb)
$$);

SELECT jobname, schedule FROM cron.job WHERE jobname LIKE 'handiplage-%' ORDER BY jobname;
