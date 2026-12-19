from django.db import migrations

FORWARD = """
LOCK TABLE credits_consumption, consumptions_consumptioncase IN ACCESS EXCLUSIVE MODE;
INSERT INTO consumptions_visitverification
    (id, tourist_id, provider_id, collaborator_id, benefit_id, benefit_title, demo,
     created_at, case_id, credit_id, repeat_visit, annulled_at, annulled_by_id, annul_reason)
SELECT c.id, c.tourist_id, c.provider_id, c.collaborator_id, c.benefit_id, c.benefit_title,
       c.benefit_demo OR p.demo, c.created_at, k.id, c.id, false,
       c.annulled_at, c.annulled_by_id, c.annul_reason
FROM credits_consumption c JOIN providers_provider p ON p.id = c.provider_id
LEFT JOIN consumptions_consumptioncase k ON k.legacy_consumption_id = c.id;
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN
    IF EXISTS (
        SELECT FROM credits_consumption c
        LEFT JOIN consumptions_visitverification v ON v.credit_id = c.id
        WHERE v.id IS NULL OR (c.collaborator_id IS NOT NULL AND v.case_id IS NULL)
    ) THEN RAISE EXCEPTION 'Acreditaciones históricas sin verificación o ficha correspondiente'; END IF;
END $$;
DROP TRIGGER commercial_legacy_insert ON credits_consumption;

CREATE FUNCTION visit_verification_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'No se puede borrar una visita';
    END IF;
    IF NEW.credit_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM credits_consumption c WHERE c.id = NEW.credit_id AND
        ROW(c.annulled_at,c.annulled_by_id,c.annul_reason) IS NOT DISTINCT FROM
        ROW(NEW.annulled_at,NEW.annulled_by_id,NEW.annul_reason)
    ) THEN RAISE EXCEPTION 'Anulación de acreditación incompatible con la visita'; END IF;
    IF TG_OP = 'UPDATE' THEN
        IF OLD.annulled_at IS NOT NULL OR NEW.annulled_at IS NULL OR
           (to_jsonb(NEW) - ARRAY['annulled_at','annulled_by_id','annul_reason']) IS DISTINCT FROM
           (to_jsonb(OLD) - ARRAY['annulled_at','annulled_by_id','annul_reason']) THEN
            RAISE EXCEPTION 'Identidad de visita inmutable';
        END IF;
        RETURN NEW;
    END IF;
    IF (NEW.benefit_id IS NULL AND NEW.benefit_title <> '') OR
       (NEW.benefit_id IS NOT NULL AND (NEW.collaborator_id IS NULL OR NEW.benefit_title = '')) THEN
        RAISE EXCEPTION 'Beneficio histórico de visita incompleto';
    END IF;
    IF NEW.repeat_visit AND NOT EXISTS (
        SELECT FROM credits_consumption c WHERE c.tourist_id = NEW.tourist_id AND c.provider_id = NEW.provider_id
        AND c.created_at <= NEW.created_at
    ) THEN RAISE EXCEPTION 'Visita adicional sin acreditación previa'; END IF;
    IF NEW.credit_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM credits_consumption c WHERE c.id = NEW.credit_id AND
        ROW(c.tourist_id,c.provider_id,c.collaborator_id,c.benefit_id,c.benefit_title,c.created_at) IS NOT DISTINCT FROM
        ROW(NEW.tourist_id,NEW.provider_id,NEW.collaborator_id,NEW.benefit_id,NEW.benefit_title,NEW.created_at)
    ) THEN RAISE EXCEPTION 'Acreditación incompatible con la visita'; END IF;
    IF NEW.case_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM consumptions_consumptioncase k WHERE k.id = NEW.case_id AND
        ROW(k.tourist_id,k.provider_id,k.collaborator_id,k.benefit_id) IS NOT DISTINCT FROM
        ROW(NEW.tourist_id,NEW.provider_id,NEW.collaborator_id,NEW.benefit_id)
        AND (k.origin = 'CONTACT' OR k.legacy_consumption_id = NEW.credit_id)
    ) THEN RAISE EXCEPTION 'Ficha incompatible con la visita'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER visit_verification_guard BEFORE INSERT OR UPDATE OR DELETE ON consumptions_visitverification
FOR EACH ROW EXECUTE FUNCTION visit_verification_guard();
"""

REVERSE = """
LOCK TABLE credits_consumption, consumptions_consumptioncase, consumptions_visitverification IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
    IF EXISTS (SELECT FROM consumptions_visitverification WHERE id IS DISTINCT FROM credit_id)
    THEN RAISE EXCEPTION 'Existen verificaciones v3; recuperar historia antes de revertir'; END IF;
END $$;
DROP TRIGGER visit_verification_guard ON consumptions_visitverification;
DROP FUNCTION visit_verification_guard();
DELETE FROM consumptions_visitverification;
CREATE TRIGGER commercial_legacy_insert AFTER INSERT ON credits_consumption
FOR EACH ROW EXECUTE FUNCTION commercial_legacy_insert();
"""


class Migration(migrations.Migration):
    dependencies = [("consumptions", "0003_visitverification"), ("commissions", "0007_commission_case")]
    operations = [migrations.RunSQL(FORWARD, REVERSE)]
