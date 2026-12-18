import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("commissions", "0006_alter_benefitcommissionrule_version"),
        ("consumptions", "0002_guard_and_backfill"),
    ]
    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.RunSQL(sql="""LOCK TABLE credits_consumption, consumptions_consumptioncase, commissions_commission IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
    IF EXISTS (SELECT FROM commissions_commission m LEFT JOIN consumptions_consumptioncase c ON c.id=m.consumption_id
       WHERE c.id IS NULL OR c.origin <> 'LEGACY' OR c.legacy_consumption_id <> m.consumption_id) THEN
        RAISE EXCEPTION 'Comisiones sin ficha histórica correspondiente';
    END IF;
END $$;
DO $$ DECLARE fk text; BEGIN
    SELECT conname INTO STRICT fk FROM pg_constraint WHERE conrelid = 'commissions_commission'::regclass
      AND contype = 'f' AND confrelid IN ('credits_consumption'::regclass, 'consumptions_consumptioncase'::regclass);
    EXECUTE format('ALTER TABLE commissions_commission DROP CONSTRAINT %I', fk);
    ALTER TABLE commissions_commission ADD CONSTRAINT commission_case_fk FOREIGN KEY (consumption_id)
      REFERENCES consumptions_consumptioncase(id) DEFERRABLE INITIALLY DEFERRED;
 END $$;
CREATE OR REPLACE FUNCTION commissions_validate_case() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    IF TG_OP = 'UPDATE' AND OLD.consumption_id IS DISTINCT FROM NEW.consumption_id THEN
                        RAISE EXCEPTION 'El consumo de una comisión es inmutable';
                    END IF;
                    IF TG_OP = 'INSERT' AND NOT EXISTS (
                        SELECT FROM consumptions_consumptioncase c LEFT JOIN credits_consumption l ON l.id = c.legacy_consumption_id
                        WHERE c.id = NEW.consumption_id AND c.benefit_id IS NOT NULL AND NOT c.benefit_demo
                        AND ((c.origin = 'LEGACY' AND l.state = 'VALID') OR (c.origin = 'CONTACT' AND c.contact_open AND NEW.verified_rate IS NULL))
                    ) THEN
                        RAISE EXCEPTION 'El consumo no es elegible para comisión';
                    END IF;
                    IF NEW.declaration_id IS NOT NULL AND EXISTS (
                        SELECT FROM consumptions_consumptioncase c WHERE c.id = NEW.consumption_id
                        AND c.origin = 'CONTACT' AND c.contact_open
                    ) THEN
                        RAISE EXCEPTION 'La declaración comercial requiere un contacto cerrado';
                    END IF;
                    IF NEW.declaration_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.declaration_id
                        AND commission_id = NEW.consumption_id AND kind = 'DECLARED'
                    ) THEN
                        RAISE EXCEPTION 'La declaración vigente no corresponde a esta comisión';
                    END IF;
                    IF NEW.approval_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.approval_id
                        AND commission_id = NEW.consumption_id AND kind = 'APPROVED'
                        AND basis_id = NEW.declaration_id
                    ) THEN
                        RAISE EXCEPTION 'La aprobación vigente no corresponde a la declaración';
                    END IF;
                    IF NEW.approval_id IS NOT NULL AND EXISTS (
                        SELECT FROM consumptions_consumptioncase c
                        JOIN commissions_commissionevent e ON e.id = NEW.approval_id
                        WHERE c.id = NEW.consumption_id AND c.origin = 'CONTACT'
                        AND ROW(e.rate, e.rule_source) IS DISTINCT FROM ROW(c.commercial_rate, c.commercial_source)
                    ) THEN
                        RAISE EXCEPTION 'La aprobación no preserva la tasa comercial fijada';
                    END IF;
                    IF NEW.payment_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.payment_id
                        AND commission_id = NEW.consumption_id AND kind IN ('PAYMENT_REPORTED', 'LATE_PAYMENT_REPORTED')
                        AND (basis_id = NEW.approval_id OR (NEW.state = 'ANNULLED' AND kind = 'LATE_PAYMENT_REPORTED'))
                    ) THEN
                        RAISE EXCEPTION 'El informe vigente no corresponde a la aprobación';
                    END IF;
                    IF NEW.last_event_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.last_event_id
                        AND commission_id = NEW.consumption_id
                    ) THEN
                        RAISE EXCEPTION 'El último evento no corresponde a esta comisión';
                    END IF;
                    RETURN NEW;
                END;
                $$;""", reverse_sql="""DO $$ DECLARE fk text; BEGIN
    SELECT conname INTO STRICT fk FROM pg_constraint WHERE conrelid = 'commissions_commission'::regclass
      AND contype = 'f' AND confrelid IN ('credits_consumption'::regclass, 'consumptions_consumptioncase'::regclass);
    EXECUTE format('ALTER TABLE commissions_commission DROP CONSTRAINT %I', fk);
    ALTER TABLE commissions_commission ADD CONSTRAINT commission_case_fk FOREIGN KEY (consumption_id)
      REFERENCES credits_consumption(id) DEFERRABLE INITIALLY DEFERRED;
 END $$;
CREATE OR REPLACE FUNCTION commissions_validate_case() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    IF TG_OP = 'UPDATE' AND OLD.consumption_id IS DISTINCT FROM NEW.consumption_id THEN
                        RAISE EXCEPTION 'El consumo de una comisión es inmutable';
                    END IF;
                    IF TG_OP = 'INSERT' AND NOT EXISTS (
                        SELECT FROM credits_consumption WHERE id = NEW.consumption_id
                        AND collaborator_id IS NOT NULL AND benefit_id IS NOT NULL AND NOT benefit_demo
                        AND state = 'VALID'
                    ) THEN
                        RAISE EXCEPTION 'El consumo no es elegible para comisión';
                    END IF;
                    IF NEW.declaration_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.declaration_id
                        AND commission_id = NEW.consumption_id AND kind = 'DECLARED'
                    ) THEN
                        RAISE EXCEPTION 'La declaración vigente no corresponde a esta comisión';
                    END IF;
                    IF NEW.approval_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.approval_id
                        AND commission_id = NEW.consumption_id AND kind = 'APPROVED'
                        AND basis_id = NEW.declaration_id
                    ) THEN
                        RAISE EXCEPTION 'La aprobación vigente no corresponde a la declaración';
                    END IF;
                    IF NEW.payment_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.payment_id
                        AND commission_id = NEW.consumption_id AND kind IN ('PAYMENT_REPORTED', 'LATE_PAYMENT_REPORTED')
                        AND (basis_id = NEW.approval_id OR (NEW.state = 'ANNULLED' AND kind = 'LATE_PAYMENT_REPORTED'))
                    ) THEN
                        RAISE EXCEPTION 'El informe vigente no corresponde a la aprobación';
                    END IF;
                    IF NEW.last_event_id IS NOT NULL AND NOT EXISTS (
                        SELECT FROM commissions_commissionevent WHERE id = NEW.last_event_id
                        AND commission_id = NEW.consumption_id
                    ) THEN
                        RAISE EXCEPTION 'El último evento no corresponde a esta comisión';
                    END IF;
                    RETURN NEW;
                END;
                $$;"""),
            ],
            state_operations=[
                migrations.RenameField(model_name="commission", old_name="consumption", new_name="case"),
                migrations.AlterField(model_name="commission", name="case", field=models.OneToOneField(
                    db_column="consumption_id", on_delete=django.db.models.deletion.PROTECT, primary_key=True,
                    related_name="commission", serialize=False, to="consumptions.consumptioncase", verbose_name="Consumo",
                )),
            ],
        ),
        migrations.RemoveConstraint(model_name="commissionevent", name="commission_declaration_complete"),
        migrations.AlterField(model_name="commissionevent", name="outcome", field=models.CharField(
            blank=True, max_length=16, verbose_name="Resultado declarado",
            choices=[("CONSUMED", "Se concretó"), ("NOT_CONSUMED", "No consumió"),
                     ("NOT_RECEIVED", "No fue recibido"), ("NO_RESPONSE", "Sin respuesta")],
        )),
        migrations.AddConstraint(model_name="commissionevent", constraint=models.CheckConstraint(
            condition=~models.Q(kind="DECLARED") | models.Q(outcome="CONSUMED", amount__isnull=False)
            | models.Q(outcome__in=("NOT_CONSUMED", "NOT_RECEIVED", "NO_RESPONSE"), amount__isnull=True),
            name="commission_declaration_complete",
        )),
    ]
