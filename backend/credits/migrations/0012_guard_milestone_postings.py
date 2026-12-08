from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("credits", "0011_milestone_cycles")]

    operations = [
        migrations.RunSQL(
            sql="""
                CREATE FUNCTION credits_milestone_posting_guard() RETURNS trigger AS $$
                DECLARE
                    linked record;
                    earned bigint;
                BEGIN
                    SELECT a.tourist_id, a.review_id, a.cycle, w.tourist_id AS wallet_owner,
                           e.kind, e.delta, e.reference
                      INTO linked
                      FROM credits_milestoneaccount a
                      CROSS JOIN credits_walletentry e
                      JOIN credits_wallet w ON w.id = e.wallet_id
                     WHERE a.id = NEW.account_id AND e.id = NEW.entry_id;

                    IF NOT FOUND OR NEW.cycle < 1 OR linked.tourist_id <> linked.wallet_owner
                       OR NEW.adjustment_id IS DISTINCT FROM linked.review_id
                       OR linked.kind <> (CASE WHEN NEW.reversal THEN 'REVERSAL' ELSE 'EARN' END)
                       OR linked.reference <> concat('milestone:', NEW.account_id, ':', NEW.cycle, ':',
                           CASE WHEN NEW.reversal THEN 'reversal' ELSE 'earn' END) THEN
                        RAISE CHECK_VIOLATION USING MESSAGE = 'Movimiento de hito inválido';
                    END IF;

                    IF NEW.reversal THEN
                        SELECT e.delta INTO earned
                          FROM credits_milestoneposting p
                          JOIN credits_walletentry e ON e.id = p.entry_id
                         WHERE p.account_id = NEW.account_id AND p.cycle = NEW.cycle AND NOT p.reversal;
                        IF NEW.cycle <> linked.cycle OR earned IS NULL OR linked.delta < -earned THEN
                            RAISE CHECK_VIOLATION USING MESSAGE = 'Reversión de hito inválida';
                        END IF;
                    ELSIF NEW.cycle <> linked.cycle::bigint + 1 OR linked.delta > 1000000 THEN
                        RAISE CHECK_VIOLATION USING MESSAGE = 'Acreditación de hito inválida';
                    END IF;
                    RETURN NEW;
                END;
                $$ LANGUAGE plpgsql;
                CREATE TRIGGER milestone_posting_valid
                    BEFORE INSERT ON credits_milestoneposting
                    FOR EACH ROW EXECUTE FUNCTION credits_milestone_posting_guard();
                CREATE TRIGGER milestone_posting_immutable
                    BEFORE UPDATE OR DELETE ON credits_milestoneposting
                    FOR EACH ROW EXECUTE FUNCTION credits_history_guard();
            """,
            reverse_sql="""
                DROP TRIGGER milestone_posting_immutable ON credits_milestoneposting;
                DROP TRIGGER milestone_posting_valid ON credits_milestoneposting;
                DROP FUNCTION credits_milestone_posting_guard();
            """,
        ),
    ]
