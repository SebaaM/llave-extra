from django.db import migrations

FORWARD = """
CREATE FUNCTION commercial_legacy_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.collaborator_id IS NOT NULL THEN
        INSERT INTO consumptions_consumptioncase (
            id, origin, tourist_id, provider_id, collaborator_id, benefit_id, benefit_title, benefit_demo,
            created_at, first_contact_at, contact_open, commercial_rate, commercial_source, legacy_consumption_id
        ) VALUES (
            NEW.id, 'LEGACY', NEW.tourist_id, NEW.provider_id, NEW.collaborator_id, NEW.benefit_id,
            NEW.benefit_title, NEW.benefit_demo, NEW.created_at, NULL, FALSE, NULL, '', NEW.id
        );
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER commercial_legacy_insert AFTER INSERT ON credits_consumption
FOR EACH ROW EXECUTE FUNCTION commercial_legacy_insert();

CREATE FUNCTION commercial_case_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.origin = 'LEGACY' AND NOT EXISTS (
            SELECT 1 FROM credits_consumption AS item WHERE item.id = NEW.id
              AND ROW(item.tourist_id, item.provider_id, item.collaborator_id, item.benefit_id,
                      item.benefit_title, item.benefit_demo, item.created_at)
                  IS NOT DISTINCT FROM
                  ROW(NEW.tourist_id, NEW.provider_id, NEW.collaborator_id, NEW.benefit_id,
                      NEW.benefit_title, NEW.benefit_demo, NEW.created_at)
        ) THEN
            RAISE EXCEPTION 'La ficha LEGACY debe preservar la acreditación de origen';
        END IF;
        RETURN NEW;
    END IF;
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'No se puede borrar una ficha comercial';
    END IF;
    IF (to_jsonb(NEW) - 'contact_open') IS DISTINCT FROM (to_jsonb(OLD) - 'contact_open')
        OR (NOT OLD.contact_open AND NEW.contact_open) THEN
        RAISE EXCEPTION 'Identidad de ficha comercial inmutable';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER commercial_case_guard BEFORE INSERT OR UPDATE OR DELETE ON consumptions_consumptioncase
FOR EACH ROW EXECUTE FUNCTION commercial_case_guard();

CREATE FUNCTION commercial_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Historia de contactos inmutable';
END;
$$;
CREATE TRIGGER commercial_event_guard BEFORE UPDATE OR DELETE ON consumptions_caseevent
FOR EACH ROW EXECUTE FUNCTION commercial_history_guard();
CREATE TRIGGER commercial_interaction_guard BEFORE UPDATE OR DELETE ON consumptions_contactinteraction
FOR EACH ROW EXECUTE FUNCTION commercial_history_guard();
CREATE TRIGGER commercial_command_guard BEFORE UPDATE OR DELETE ON consumptions_contactcommand
FOR EACH ROW EXECUTE FUNCTION commercial_history_guard();
"""

REVERSE = """
DROP TRIGGER commercial_command_guard ON consumptions_contactcommand;
DROP TRIGGER commercial_interaction_guard ON consumptions_contactinteraction;
DROP TRIGGER commercial_event_guard ON consumptions_caseevent;
DROP FUNCTION commercial_history_guard();
DROP TRIGGER commercial_case_guard ON consumptions_consumptioncase;
DROP FUNCTION commercial_case_guard();
DROP TRIGGER commercial_legacy_insert ON credits_consumption;
DROP FUNCTION commercial_legacy_insert();
"""


def backfill(apps, schema_editor):
    # The insertion trigger is already present. The migration's table lock blocks older
    # writers until commit, and the trigger then handles their inserts too.
    Consumption = apps.get_model("credits", "Consumption")
    Case = apps.get_model("consumptions", "ConsumptionCase")
    batch = []
    for item in Consumption.objects.using(schema_editor.connection.alias).filter(
        collaborator__isnull=False,
    ).iterator(chunk_size=1000):
        batch.append(Case(
            id=item.pk, origin="LEGACY", tourist_id=item.tourist_id, provider_id=item.provider_id,
            collaborator_id=item.collaborator_id, benefit_id=item.benefit_id, benefit_title=item.benefit_title,
            benefit_demo=item.benefit_demo, created_at=item.created_at, legacy_consumption_id=item.pk,
        ))
        if len(batch) == 1000:
            Case.objects.using(schema_editor.connection.alias).bulk_create(batch, ignore_conflicts=True)
            batch.clear()
    if batch:
        Case.objects.using(schema_editor.connection.alias).bulk_create(batch, ignore_conflicts=True)
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("""
            SELECT EXISTS (
                SELECT 1 FROM credits_consumption AS source
                LEFT JOIN consumptions_consumptioncase AS target ON target.id = source.id
                WHERE source.collaborator_id IS NOT NULL AND (
                    target.id IS NULL OR target.origin <> 'LEGACY'
                    OR ROW(target.tourist_id, target.provider_id, target.collaborator_id,
                           target.benefit_id, target.benefit_title, target.benefit_demo, target.created_at)
                       IS DISTINCT FROM
                       ROW(source.tourist_id, source.provider_id, source.collaborator_id,
                           source.benefit_id, source.benefit_title, source.benefit_demo, source.created_at)
                )
            )
        """)
        if cursor.fetchone()[0]:
            raise RuntimeError("La migración no preservó la identidad de todos los referidos.")


class Migration(migrations.Migration):
    dependencies = [("consumptions", "0001_initial")]
    operations = [
        migrations.RunSQL(FORWARD, REVERSE),
        migrations.RunPython(backfill, reverse_code=migrations.RunPython.noop),
    ]
