-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · template catalogue
--
-- Mirrors src/features/templates/catalog.ts (visual data) and the Uzbek names
-- and descriptions in src/i18n/messages/uz.json. tests/integration/database
-- checks that this seed and the catalogue agree, so change both together: add
-- a NEW migration that upserts the changed rows rather than editing this one.
-- Slugs are permanent; retire a template with is_active = false.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.templates
  (slug, name, description, theme_config, tier, occasions, opening_style, is_active, featured, sort_order)
values
  ('oq-ahd', 'Oq ahd', 'Paxtadek oq qog‘oz va bordo ichki qoplama, bosh harfingiz bilan muhrlangan. Tortmada saqlangan xat kabi ikki sekin buklamda ochiladi.', '{"paper":"#F1EADF","liner":"#642B3B","seal":"#642B3B","monogram":"V"}'::jsonb, 'atelier', array['anniversary'], 'twoFolds', true, true, 0),
  ('nokturn', 'Nokturn', 'Siyoh rang qog‘oz va oltin mum — uzoqdagi odamga, kech tunda o‘qish uchun. Bitta sokin buklamda ochiladi.', '{"paper":"#2F2A27","liner":"#B49A70","seal":"#B49A70","monogram":"N"}'::jsonb, 'included', array['distance'], 'oneFold', true, false, 1),
  ('atirgul-albomi', 'Atirgul albomi', 'Xira atirgul qog‘oz va qirmizi mum. Xatdan keyin suratlar albom kabi birma-bir varaqlanadi.', '{"paper":"#E8D6D0","liner":"#642B3B","seal":"#7A2E40","monogram":"R"}'::jsonb, 'included', array['birthday'], 'twoFolds', true, false, 2),
  ('zigir-maktub', 'Zig‘ir maktub', 'Zig‘ir rang qog‘oz va siyoh mum, ortiqcha bezaksiz. Minnatdorlik yoki kechirim so‘zlari o‘z-o‘zidan yetarli bo‘lganda.', '{"paper":"#E7E0D5","liner":"#292522","seal":"#292522","monogram":"T"}'::jsonb, 'included', array['thanks', 'apology'], 'oneFold', true, false, 3),
  ('tun-ahdi', 'Tun ahdi', 'Qirmizi-qora konvert, oltin rang qoplama va oltin mum. Eng oxirida yashirin sahifa kutadi.', '{"paper":"#3A2A2E","liner":"#D9C29A","seal":"#B49A70","monogram":"M"}'::jsonb, 'atelier', array['anniversary'], 'twoFolds', true, false, 4),
  ('ilk-qor', 'Ilk qor', 'Qordek oq qog‘oz va oltin mum. Hech qanday sababsiz yoziladigan qisqa xatlar uchun.', '{"paper":"#F7F4EE","liner":"#B49A70","seal":"#B49A70","monogram":"F"}'::jsonb, 'included', array['just'], 'oneFold', true, false, 5),
  ('kichkintoy', 'Kichkintoy', 'Iliq pushti qog‘oz va oltin mum, lenta bilan bog‘langan. Yillar o‘tib o‘qiladigan birinchi xat uchun.', '{"paper":"#EFE3DC","liner":"#B49A70","seal":"#B49A70","monogram":"A"}'::jsonb, 'atelier', array['arrival'], 'ribbon', true, false, 6),
  ('katta-dasturxon', 'Katta dasturxon', 'Tuproq-atirgul rang qog‘oz va bordo mum. Butun oila nomidan yoziladigan minnatdorlik xati uchun.', '{"paper":"#DCC7C1","liner":"#292522","seal":"#642B3B","monogram":"L"}'::jsonb, 'included', array['thanks'], 'twoFolds', true, false, 7)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  theme_config = excluded.theme_config,
  tier = excluded.tier,
  occasions = excluded.occasions,
  opening_style = excluded.opening_style,
  is_active = excluded.is_active,
  featured = excluded.featured,
  sort_order = excluded.sort_order;
