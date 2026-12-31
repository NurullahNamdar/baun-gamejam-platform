-- Şemada ifade edilemeyen bütünlük kuralları. Servis kontrolleri atlanırsa bile veritabanı bunları uygular.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
-- Aynı ekipman aynı anda iki yere tahsis edilemez.
ALTER TABLE equipment_assignments ADD CONSTRAINT equipment_assignments_no_overlap
  EXCLUDE USING gist (equipment_id WITH =, tstzrange(from_at, to_at) WITH &&);
--> statement-breakpoint
-- AT-20: yayınlanmış, dondurulmuş veya yerini yenisine bırakmış tema sürümünün içeriği değişmez.
CREATE FUNCTION guard_theme_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'DRAFT' AND (NEW.tokens, NEW.layout, NEW.version, NEW.event_id) IS DISTINCT FROM (OLD.tokens, OLD.layout, OLD.version, OLD.event_id)
     OR OLD.status <> 'DRAFT' AND (NEW.logo_file_id IS DISTINCT FROM OLD.logo_file_id OR NEW.cover_file_id IS DISTINCT FROM OLD.cover_file_id)
     OR OLD.status = 'FROZEN' AND NEW.status <> 'FROZEN' THEN
    RAISE EXCEPTION 'theme version is immutable' USING ERRCODE = 'GJ001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER event_themes_immutable BEFORE UPDATE ON event_themes FOR EACH ROW EXECUTE FUNCTION guard_theme_immutable();
--> statement-breakpoint
-- AT-16: onaylanan hakedişin süresi, oranı ve tutarı değişmez; düzeltme payout_adjustments ile yapılır.
CREATE FUNCTION guard_payout_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'PENDING_PAYMENT' THEN RAISE EXCEPTION 'approved payout cannot be deleted' USING ERRCODE = 'GJ002'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'PENDING_PAYMENT' AND (
       (NEW.approved_minutes, NEW.hourly_rate_kurus, NEW.amount_kurus, NEW.staff_id) IS DISTINCT FROM (OLD.approved_minutes, OLD.hourly_rate_kurus, OLD.amount_kurus, OLD.staff_id)
       OR NEW.status = 'PENDING_PAYMENT' OR (OLD.status = 'PAID' AND NEW.status <> 'PAID')) THEN
    RAISE EXCEPTION 'approved payout is locked' USING ERRCODE = 'GJ002';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER payouts_locked BEFORE UPDATE OR DELETE ON payouts FOR EACH ROW EXECUTE FUNCTION guard_payout_locked();
--> statement-breakpoint
-- AT-14: gönderilmiş jüri değerlendirmesi ve puanları değişmez.
CREATE FUNCTION guard_evaluation_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'SUBMITTED' THEN RAISE EXCEPTION 'submitted evaluation is locked' USING ERRCODE = 'GJ003'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER jury_evaluations_locked BEFORE UPDATE ON jury_evaluations FOR EACH ROW EXECUTE FUNCTION guard_evaluation_locked();
--> statement-breakpoint
CREATE FUNCTION guard_jury_score() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st review_status; lo integer; hi integer;
BEGIN
  SELECT status INTO st FROM jury_evaluations WHERE id = COALESCE(NEW.evaluation_id, OLD.evaluation_id);
  IF st = 'SUBMITTED' THEN RAISE EXCEPTION 'submitted evaluation is locked' USING ERRCODE = 'GJ003'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT min_score, max_score INTO lo, hi FROM jury_criteria WHERE id = NEW.criterion_id;
  IF NEW.score < lo OR NEW.score > hi THEN RAISE EXCEPTION 'score out of range' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER jury_scores_guard BEFORE INSERT OR UPDATE OR DELETE ON jury_scores FOR EACH ROW EXECUTE FUNCTION guard_jury_score();
--> statement-breakpoint
-- AT-13: kesinleşen oyun sürümü değişmez.
CREATE FUNCTION guard_final_build() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.is_final THEN RAISE EXCEPTION 'final build is locked' USING ERRCODE = 'GJ004'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER game_builds_final BEFORE UPDATE ON game_builds FOR EACH ROW EXECUTE FUNCTION guard_final_build();
--> statement-breakpoint
-- Denetim kaydı ve hakediş düzeltmeleri yalnızca eklenir.
CREATE FUNCTION guard_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'GJ005';
END $$;
--> statement-breakpoint
CREATE TRIGGER payout_adjustments_append_only BEFORE UPDATE OR DELETE ON payout_adjustments FOR EACH ROW EXECUTE FUNCTION guard_append_only();
--> statement-breakpoint
CREATE FUNCTION guard_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Hesap anonimleştirildiğinde yalnızca actor_id boşaltılabilir.
  IF (NEW.action, NEW.entity_type, NEW.entity_id, NEW.detail, NEW.created_at) IS DISTINCT FROM (OLD.action, OLD.entity_type, OLD.entity_id, OLD.detail, OLD.created_at) THEN
    RAISE EXCEPTION 'audit log is append-only' USING ERRCODE = 'GJ005';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE ON audit_logs FOR EACH ROW EXECUTE FUNCTION guard_audit_log();
