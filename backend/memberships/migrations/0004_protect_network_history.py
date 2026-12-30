from django.db import migrations

IMMUTABLE_TABLES = (
    "memberships_networkenrollmentperiod",
    "memberships_networktermsacceptance",
    "memberships_networkplanrevision",
    "memberships_termsacceptancecommand",
)


def forward(apps, schema_editor):
    schema_editor.execute("""
        ALTER TABLE memberships_networkplan ADD CONSTRAINT network_plan_price_finite CHECK (price <> 'NaN'::numeric);
        ALTER TABLE memberships_networkenrollmentperiod ADD CONSTRAINT network_period_price_finite CHECK (price <> 'NaN'::numeric);
        CREATE FUNCTION memberships_validate_period() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE plan_row memberships_networkplan%%ROWTYPE;
        BEGIN
            PERFORM id FROM providers_provider WHERE id = NEW.provider_id FOR UPDATE;
            SELECT * INTO plan_row FROM memberships_networkplan WHERE id = NEW.plan_id FOR UPDATE;
            IF NOT FOUND OR NOT plan_row.active OR NEW.plan_name <> plan_row.name
                OR NEW.price <> plan_row.price OR NEW.months <> plan_row.months
                OR NEW.ends_on <> (NEW.starts_on + make_interval(months => NEW.months))::date THEN
                RAISE EXCEPTION 'El período debe conservar las condiciones del plan contratado' USING ERRCODE = '23514';
            END IF;
            RETURN NEW;
        END;
        $$;
        CREATE TRIGGER validate_network_period BEFORE INSERT ON memberships_networkenrollmentperiod
        FOR EACH ROW EXECUTE FUNCTION memberships_validate_period();

        CREATE FUNCTION memberships_validate_acceptance() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            PERFORM id FROM accounts_user WHERE id = NEW.actor_id AND role = 'PROVIDER' AND is_active FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Solo un titular activo puede aceptar las condiciones' USING ERRCODE = '23514';
            END IF;
            PERFORM id FROM providers_provider WHERE id = NEW.provider_id FOR UPDATE;
            PERFORM id FROM providers_providermembership WHERE user_id = NEW.actor_id AND provider_id = NEW.provider_id FOR UPDATE;
            IF NOT FOUND OR NOT EXISTS (
                SELECT 1 FROM memberships_networkpolicy policy JOIN memberships_networkterms terms ON terms.id = policy.terms_id
                WHERE policy.singleton = 1 AND terms.id = NEW.terms_id AND terms.published_at IS NOT NULL
            ) THEN
                RAISE EXCEPTION 'Se requiere titularidad y condiciones publicadas vigentes' USING ERRCODE = '23514';
            END IF;
            RETURN NEW;
        END;
        $$;
        CREATE TRIGGER validate_network_acceptance BEFORE INSERT ON memberships_networktermsacceptance
        FOR EACH ROW EXECUTE FUNCTION memberships_validate_acceptance();
    """)
    schema_editor.execute("""
        CREATE FUNCTION memberships_immutable_history() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'El registro de adhesión es histórico e inmutable' USING ERRCODE = '23514';
        END;
        $$;
    """)
    for table in IMMUTABLE_TABLES:
        schema_editor.execute(f"""
            CREATE TRIGGER immutable_network_history BEFORE UPDATE OR DELETE ON {table}
            FOR EACH ROW EXECUTE FUNCTION memberships_immutable_history();
        """)
    schema_editor.execute("""
        CREATE FUNCTION memberships_immutable_terms() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            IF OLD.published_at IS NOT NULL THEN
                RAISE EXCEPTION 'Las condiciones publicadas son inmutables' USING ERRCODE = '23514';
            END IF;
            IF TG_OP = 'DELETE' THEN
                RETURN OLD;
            END IF;
            RETURN NEW;
        END;
        $$;
        CREATE TRIGGER immutable_network_terms BEFORE UPDATE OR DELETE ON memberships_networkterms
        FOR EACH ROW EXECUTE FUNCTION memberships_immutable_terms();
    """)


def reverse(apps, schema_editor):
    for table in IMMUTABLE_TABLES:
        schema_editor.execute(f"DROP TRIGGER immutable_network_history ON {table}")
    schema_editor.execute("DROP TRIGGER immutable_network_terms ON memberships_networkterms")
    schema_editor.execute("DROP FUNCTION memberships_immutable_history()")
    schema_editor.execute("DROP FUNCTION memberships_immutable_terms()")
    schema_editor.execute("DROP TRIGGER validate_network_period ON memberships_networkenrollmentperiod")
    schema_editor.execute("DROP TRIGGER validate_network_acceptance ON memberships_networktermsacceptance")
    schema_editor.execute("DROP FUNCTION memberships_validate_period()")
    schema_editor.execute("DROP FUNCTION memberships_validate_acceptance()")
    schema_editor.execute("ALTER TABLE memberships_networkplan DROP CONSTRAINT network_plan_price_finite")
    schema_editor.execute("ALTER TABLE memberships_networkenrollmentperiod DROP CONSTRAINT network_period_price_finite")


class Migration(migrations.Migration):
    dependencies = [("memberships", "0003_networkplanrevision_networkplan_revision_and_more")]
    operations = [migrations.RunPython(forward, reverse)]
