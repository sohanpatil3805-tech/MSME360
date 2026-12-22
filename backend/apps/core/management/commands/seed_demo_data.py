"""Django management command to seed reproducible synthetic MSME demo scenarios."""

from datetime import date

from django.core.management.base import BaseCommand, CommandError

from apps.core.demo_data import SCENARIO_KEYS, seed_demo_scenarios
from apps.core.demo_data.generator import DEFAULT_DEMO_OWNER_EMAIL


class Command(BaseCommand):
    help = (
        "Generate deterministic, fictional MSME demo business scenarios "
        "(manufacturing, retail, services, stressed, growing). Safe to re-run without duplicates."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--scenario",
            action="append",
            choices=SCENARIO_KEYS,
            dest="scenarios",
            help="Scenario key to seed (repeatable). Defaults to --all if omitted.",
        )
        parser.add_argument(
            "--all",
            action="store_true",
            help="Seed all five fictional MSME demo scenarios.",
        )
        parser.add_argument(
            "--reset",
            action="store_true",
            help=(
                "Delete and recreate ONLY the selected DEMO-* fictional businesses. "
                "Blocked in production and never touches real user businesses."
            ),
        )
        parser.add_argument(
            "--seed",
            type=int,
            default=42,
            help="Deterministic PRNG seed (default: 42).",
        )
        parser.add_argument(
            "--reference-date",
            type=str,
            default=None,
            help="Optional ISO reference date YYYY-MM-DD for reproducible 12-month windows.",
        )
        parser.add_argument(
            "--owner-email",
            type=str,
            default=DEFAULT_DEMO_OWNER_EMAIL,
            help=f"Demo owner email (default: {DEFAULT_DEMO_OWNER_EMAIL}).",
        )

    def handle(self, *args, **options):
        selected = options.get("scenarios") or []
        seed_all = bool(options.get("all"))

        if seed_all or not selected:
            scenario_keys = list(SCENARIO_KEYS)
        else:
            # Preserve order while deduplicating
            scenario_keys = list(dict.fromkeys(selected))

        ref_date = None
        if options.get("reference_date"):
            try:
                ref_date = date.fromisoformat(options["reference_date"])
            except ValueError as exc:
                raise CommandError(
                    f"Invalid --reference-date '{options['reference_date']}'. Use YYYY-MM-DD."
                ) from exc

        try:
            summary = seed_demo_scenarios(
                scenario_keys=scenario_keys,
                seed=options["seed"],
                reset=bool(options["reset"]),
                reference_date=ref_date,
                owner_email=options["owner_email"],
            )
        except Exception as exc:
            raise CommandError(str(exc)) from exc

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded MSME360 fictional demo data (seed={summary.seed}, "
                f"reference_date={summary.reference_date.isoformat()}, "
                f"owner={summary.owner_email})"
            )
        )
        for item in summary.scenarios:
            state = (
                "SKIPPED (already exists)"
                if item.skipped_existing
                else "RESET & CREATED"
                if item.reset_performed
                else "CREATED"
            )
            self.stdout.write(
                f"  - [{item.scenario}] {item.business_name} ({item.business_code}) — {state}\n"
                f"      customers={item.customers}, suppliers={item.suppliers}, "
                f"transactions={item.transactions}, invoices={item.invoices} "
                f"(cust={item.customer_invoices}, supp={item.supplier_invoices}, "
                f"payments={item.invoice_payments}), "
                f"inventory={item.inventory_items} (movements={item.inventory_movements}), "
                f"loans={item.loans}, notifications={item.notifications}"
            )
