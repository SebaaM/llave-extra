from django.db import migrations

PERIOD_BODY = """
    PERFORM id FROM providers_provider WHERE id = NEW.provider_id FOR UPDATE;
    SELECT * INTO plan_row FROM memberships_networkplan WHERE id = NEW.plan_id FOR UPDATE;
    IF NOT FOUND OR NOT plan_row.active OR NEW.plan_name <> plan_row.name
        OR NEW.price <> plan_row.price OR NEW.months <> plan_row.months
        OR NEW.ends_on <> (NEW.starts_on + make_interval(months => NEW.months))::date THEN
        RAISE EXCEPTION 'El período debe conservar las condiciones del plan contratado' USING ERRCODE = '23514';
    END IF;
"""

ADMIN_CHECK = """
    PERFORM id FROM accounts_user
    WHERE id = NEW.actor_id AND role = 'ADMIN' AND is_active AND is_staff AND is_superuser FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Se requiere un administrador activo y autorizado' USING ERRCODE = '23514';
    END IF;
"""


def period_function(check):
    return f"""
        CREATE OR REPLACE FUNCTION memberships_validate_period() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE plan_row RECORD;
        BEGIN
            {check}
            {PERIOD_BODY}
            RETURN NEW;
        END;
        $$;
    """


def forward(apps, schema_editor):
    schema_editor.execute(period_function(ADMIN_CHECK + """
        IF NEW.paid_on > (statement_timestamp() AT TIME ZONE 'America/Argentina/Ushuaia')::date THEN
            RAISE EXCEPTION 'La fecha de cobro no puede ser futura' USING ERRCODE = '23514';
        END IF;
    """))
    schema_editor.execute(f"""
        CREATE FUNCTION memberships_validate_admin_author() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            {ADMIN_CHECK}
            RETURN NEW;
        END;
        $$;
        CREATE TRIGGER validate_network_plan_author BEFORE INSERT ON memberships_networkplanrevision
        FOR EACH ROW EXECUTE FUNCTION memberships_validate_admin_author();
        CREATE TRIGGER validate_network_terms_author BEFORE INSERT ON memberships_networkterms
        FOR EACH ROW EXECUTE FUNCTION memberships_validate_admin_author();
    """)


def reverse(apps, schema_editor):
    schema_editor.execute("""
        DROP TRIGGER validate_network_plan_author ON memberships_networkplanrevision;
        DROP TRIGGER validate_network_terms_author ON memberships_networkterms;
        DROP FUNCTION memberships_validate_admin_author();
    """)
    schema_editor.execute(period_function(""))


class Migration(migrations.Migration):
    dependencies = [("memberships", "0004_protect_network_history")]
    operations = [migrations.RunPython(forward, reverse)]
