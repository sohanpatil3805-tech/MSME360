"""Input checks and response shapes of the digital twin and growth advisor endpoints."""

from decimal import Decimal

from rest_framework import serializers

from apps.financial_data.health_serializers import EvidenceSerializer
from apps.financial_data.stress_serializers import BasisSerializer, CategorySerializer
from domain.engines import digital_twin as twin

COST_FIELDS = {
    "material_cost_change_percent": twin.MATERIALS,
    "salary_change_percent": twin.SALARIES,
    "utility_change_percent": twin.UTILITIES,
    "logistics_change_percent": twin.LOGISTICS,
}


class StrictSerializer(serializers.Serializer):
    """A misspelled field would silently give the baseline, so unknown names are refused."""

    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = sorted(set(data) - set(self.fields))
            if unknown:
                raise serializers.ValidationError({name: "Unknown field." for name in unknown})
        return super().to_internal_value(data)


class PercentField(serializers.DecimalField):
    def __init__(self, **kwargs):
        kwargs.setdefault("min_value", Decimal("-100"))
        kwargs.setdefault("max_value", Decimal("200"))
        super().__init__(max_digits=5, decimal_places=2, required=False, **kwargs)


class NewLoanSerializer(StrictSerializer):
    amount = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("1000"), max_value=Decimal("1000000000")
    )
    annual_interest_rate = serializers.DecimalField(
        max_digits=5, decimal_places=2, min_value=Decimal("0"), max_value=Decimal("60")
    )
    tenure_months = serializers.IntegerField(min_value=1, max_value=120)


class SimulationRequestSerializer(StrictSerializer):
    horizon_months = serializers.ChoiceField(choices=twin.HORIZONS, default=6)
    revenue_change_percent = PercentField(default=Decimal("0"))
    expense_change_percent = PercentField(default=Decimal("0"))
    material_cost_change_percent = PercentField(allow_null=True)
    salary_change_percent = PercentField(allow_null=True)
    utility_change_percent = PercentField(allow_null=True)
    logistics_change_percent = PercentField(allow_null=True)
    payment_delay_days = serializers.IntegerField(min_value=0, max_value=180, default=0)
    new_loan = NewLoanSerializer(required=False, allow_null=True)

    def to_scenario(self) -> twin.Scenario:
        data = self.validated_data
        loan = data.get("new_loan")
        return twin.Scenario(
            revenue_percent=data["revenue_change_percent"],
            expense_percent=data["expense_change_percent"],
            line_percents={
                line: data[name]
                for name, line in COST_FIELDS.items()
                if data.get(name) is not None
            },
            delay_days=data["payment_delay_days"],
            loan=(
                twin.NewLoan(loan["amount"], loan["annual_interest_rate"], loan["tenure_months"])
                if loan
                else None
            ),
        )


# response shapes, only used for the OpenAPI docs


class TwinBasisSerializer(BasisSerializer):
    status = serializers.CharField()
    reason = serializers.CharField(allow_blank=True)
    horizon_months = serializers.IntegerField()
    confidence = serializers.CharField(allow_null=True)
    confidence_reason = serializers.CharField(allow_blank=True)
    assumptions = serializers.ListField(child=serializers.CharField())


class HorizonOptionSerializer(serializers.Serializer):
    months = serializers.IntegerField()
    available = serializers.BooleanField()
    reason = serializers.CharField(allow_blank=True)


class AvailabilitySerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    available = serializers.BooleanField()
    detail = serializers.CharField()


class RecentAverageSerializer(serializers.Serializer):
    months = serializers.ListField(child=serializers.CharField())
    revenue = serializers.CharField(allow_null=True)
    expenses = serializers.CharField(allow_null=True)
    operating_profit = serializers.CharField(allow_null=True)
    net_cash_flow = serializers.CharField(allow_null=True)


class BalancesSerializer(serializers.Serializer):
    receivables = serializers.CharField(allow_null=True)
    payables = serializers.CharField(allow_null=True)
    monthly_loan_repayments = serializers.CharField(allow_null=True)
    bank_balance = serializers.CharField(allow_null=True)


class CostLineSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    available = serializers.BooleanField()
    monthly_average = serializers.CharField(allow_null=True)


class ScoreSerializer(serializers.Serializer):
    score = serializers.FloatField(allow_null=True)
    category = CategorySerializer()


class CurrentScoresSerializer(serializers.Serializer):
    financial_health = ScoreSerializer()
    business_stress = ScoreSerializer()


class ProjectedMonthSerializer(serializers.Serializer):
    period = serializers.CharField()
    revenue = serializers.CharField()
    expenses = serializers.CharField()
    operating_profit = serializers.CharField()
    cash_inflow = serializers.CharField()
    cash_outflow = serializers.CharField()
    loan_repayments = serializers.CharField()
    net_cash_flow = serializers.CharField()
    cumulative_net_cash_flow = serializers.CharField()


class ProjectionSerializer(serializers.Serializer):
    months = ProjectedMonthSerializer(many=True)
    cash_needed = serializers.CharField()
    received_after_period = serializers.CharField()


class TwinBaselineSerializer(TwinBasisSerializer):
    horizon_options = HorizonOptionSerializer(many=True)
    data_availability = AvailabilitySerializer(many=True)
    recent_monthly_average = RecentAverageSerializer()
    balances = BalancesSerializer()
    cost_lines = CostLineSerializer(many=True)
    payment_delay_available = serializers.BooleanField()
    current_scores = CurrentScoresSerializer()
    projection = ProjectionSerializer(allow_null=True)


class TwinBaselineEnvelopeSerializer(serializers.Serializer):
    data = TwinBaselineSerializer()


class AdviceSerializer(serializers.Serializer):
    code = serializers.CharField()
    area = serializers.CharField()
    kind = serializers.CharField()
    title = serializers.CharField()
    description = serializers.CharField()
    reason = serializers.CharField()
    expected_direction = serializers.CharField()
    priority = serializers.CharField()
    suggested_action = serializers.CharField()
    confidence = serializers.CharField()
    metric = EvidenceSerializer()
    evidence = EvidenceSerializer(many=True)


class ScenarioSerializer(serializers.Serializer):
    revenue_change_percent = serializers.FloatField()
    expense_change_percent = serializers.FloatField()
    cost_changes = serializers.DictField(child=serializers.FloatField())
    payment_delay_days = serializers.IntegerField()
    has_new_loan = serializers.BooleanField()
    is_baseline = serializers.BooleanField()


class ComparisonRowSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    available = serializers.BooleanField()
    baseline = serializers.CharField(allow_null=True)
    scenario = serializers.CharField(allow_null=True)
    difference = serializers.CharField(allow_null=True)
    difference_percent = serializers.FloatField(allow_null=True)
    direction = serializers.CharField(allow_null=True)
    effect = serializers.CharField(allow_null=True)
    basis = serializers.CharField()
    confidence = serializers.CharField(allow_null=True)


class BothProjectionsSerializer(serializers.Serializer):
    baseline = ProjectionSerializer()
    scenario = ProjectionSerializer()


class ContributionSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    net_cash_effect = serializers.CharField()
    profit_effect = serializers.CharField()
    explanation = serializers.CharField()


class ScenarioWarningSerializer(serializers.Serializer):
    code = serializers.CharField()
    title = serializers.CharField()
    severity = serializers.CharField()
    explanation = serializers.CharField()


class LoanResultSerializer(serializers.Serializer):
    amount = serializers.CharField()
    annual_interest_rate = serializers.FloatField()
    tenure_months = serializers.IntegerField()
    repayment_frequency = serializers.CharField()
    emi = serializers.CharField()
    total_interest = serializers.CharField()
    total_repayment = serializers.CharField()
    final_instalment = serializers.CharField()
    repaid_in_period = serializers.CharField(allow_null=True)
    debt_cover = serializers.FloatField(allow_null=True)
    debt_pressure = serializers.CharField(allow_null=True)
    note = serializers.CharField()


class ScoreImpactSerializer(serializers.Serializer):
    status = serializers.CharField()
    baseline = ScoreSerializer()
    scenario = ScoreSerializer()
    difference = serializers.FloatField(allow_null=True)
    method = serializers.CharField()


class ScoredPartSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    baseline = serializers.FloatField(allow_null=True)
    scenario = serializers.FloatField(allow_null=True)


class HealthDriverSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    effect = serializers.CharField()
    baseline_score = serializers.FloatField()
    scenario_score = serializers.FloatField()
    explanation = serializers.CharField()


class HealthImpactSerializer(ScoreImpactSerializer):
    components = ScoredPartSerializer(many=True)
    drivers = HealthDriverSerializer(many=True)
    note = serializers.CharField(allow_blank=True)


class ChangedIndicatorSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    baseline_severity = serializers.CharField()
    scenario_severity = serializers.CharField()
    effect = serializers.CharField()
    new_warning = serializers.BooleanField()
    explanation = serializers.CharField()


class StressImpactSerializer(ScoreImpactSerializer):
    changed_indicators = ChangedIndicatorSerializer(many=True)


class ScoreImpactsSerializer(serializers.Serializer):
    financial_health = HealthImpactSerializer()
    business_stress = StressImpactSerializer()


class SimulationSerializer(TwinBasisSerializer):
    scenario = ScenarioSerializer()
    not_applied = serializers.ListField(child=serializers.CharField())
    comparison = ComparisonRowSerializer(many=True)
    projection = BothProjectionsSerializer(allow_null=True)
    contributions = ContributionSerializer(many=True)
    warnings = ScenarioWarningSerializer(many=True)
    loan = LoanResultSerializer(allow_null=True)
    score_impact = ScoreImpactsSerializer()
    advice = AdviceSerializer(many=True)


class SimulationEnvelopeSerializer(serializers.Serializer):
    data = SimulationSerializer()


class GrowthAdvisorSerializer(BasisSerializer):
    opportunities = AdviceSerializer(many=True)
    warnings = AdviceSerializer(many=True)


class GrowthAdvisorEnvelopeSerializer(serializers.Serializer):
    data = GrowthAdvisorSerializer()
