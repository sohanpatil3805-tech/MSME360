"""Response shapes of the stress radar and cashflow rescue endpoints, for the OpenAPI docs."""

from rest_framework import serializers

from apps.financial_data.health_serializers import EvidenceSerializer


class PeriodSerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    balances_as_of = serializers.DateField()


class DataQualitySerializer(serializers.Serializer):
    score = serializers.FloatField(allow_null=True)
    records_checked = serializers.IntegerField()
    months_recorded = serializers.IntegerField()
    months_expected = serializers.IntegerField()


class BasisSerializer(serializers.Serializer):
    currency = serializers.CharField()
    assessment_period = PeriodSerializer()
    data_quality = DataQualitySerializer()
    has_records = serializers.BooleanField()
    limitations = serializers.ListField(child=serializers.CharField())
    engine_version = serializers.CharField()
    calculated_at = serializers.DateTimeField()


class CategorySerializer(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()


class ThresholdSerializer(serializers.Serializer):
    severity = serializers.CharField()
    minimum = serializers.FloatField()


class DetectionRuleSerializer(serializers.Serializer):
    measures = serializers.CharField()
    thresholds = ThresholdSerializer(many=True)


class ComparisonSerializer(serializers.Serializer):
    current_label = serializers.CharField()
    current = serializers.JSONField()
    previous_label = serializers.CharField()
    previous = serializers.JSONField()
    unit = serializers.CharField()


class StressIndicatorSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    status = serializers.CharField()
    severity = serializers.CharField(allow_null=True)
    value = serializers.JSONField(allow_null=True)
    unit = serializers.CharField()
    comparison = ComparisonSerializer(allow_null=True)
    detection_rule = DetectionRuleSerializer()
    explanation = serializers.CharField()
    evidence = EvidenceSerializer(many=True)
    recommended_action = serializers.CharField()
    weight_percent = serializers.FloatField()
    contribution = serializers.FloatField(allow_null=True)


class StressFactorSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    severity = serializers.CharField()
    contribution = serializers.FloatField(allow_null=True)
    explanation = serializers.CharField()


class StressActionSerializer(serializers.Serializer):
    indicator = serializers.CharField()
    severity = serializers.CharField()
    action = serializers.CharField()


class StressMonthSerializer(serializers.Serializer):
    period = serializers.CharField()
    revenue = serializers.CharField()
    expenses = serializers.CharField()
    net_cash_movement = serializers.CharField()
    cumulative_net_movement = serializers.CharField()


class HealthReferenceSerializer(serializers.Serializer):
    score = serializers.FloatField(allow_null=True)
    category = CategorySerializer()


class BusinessStressSerializer(BasisSerializer):
    status = serializers.CharField()
    overall_score = serializers.FloatField(allow_null=True)
    score_scale = serializers.DictField()
    category = CategorySerializer()
    category_bands = serializers.ListField(child=serializers.DictField())
    category_raised = serializers.BooleanField()
    coverage_percent = serializers.FloatField()
    summary = serializers.CharField()
    counts = serializers.DictField(child=serializers.IntegerField())
    indicators = StressIndicatorSerializer(many=True)
    major_factors = StressFactorSerializer(many=True)
    priority_actions = StressActionSerializer(many=True)
    monthly_trend = StressMonthSerializer(many=True)
    financial_health = HealthReferenceSerializer()


class PriorityFactorSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    score = serializers.FloatField()
    weight = serializers.FloatField()
    detail = serializers.CharField()


class RelatedRecordSerializer(serializers.Serializer):
    type = serializers.CharField()
    id = serializers.CharField()
    label = serializers.CharField()
    amount = serializers.CharField(allow_null=True)
    detail = serializers.CharField(allow_blank=True)


class RescueRecommendationSerializer(serializers.Serializer):
    id = serializers.CharField()
    code = serializers.CharField()
    category = serializers.CharField()
    title = serializers.CharField()
    description = serializers.CharField()
    reason = serializers.CharField()
    potential_impact = serializers.CharField()
    suggested_action = serializers.CharField()
    amount = serializers.CharField(allow_null=True)
    due_date = serializers.DateField(allow_null=True)
    priority = serializers.CharField()
    priority_score = serializers.FloatField()
    priority_factors = PriorityFactorSerializer(many=True)
    confidence = serializers.CharField()
    evidence = EvidenceSerializer(many=True)
    related = RelatedRecordSerializer(many=True)
    related_total = serializers.IntegerField()


class RescueRiskSerializer(serializers.Serializer):
    code = serializers.CharField()
    title = serializers.CharField()
    status = serializers.CharField()
    severity = serializers.CharField(allow_null=True)
    explanation = serializers.CharField()
    evidence = EvidenceSerializer(many=True)


class LiquidityCheckSerializer(serializers.Serializer):
    label = serializers.CharField()
    severity = serializers.CharField(allow_null=True)


class LiquiditySerializer(serializers.Serializer):
    status = serializers.CharField()
    explanation = serializers.CharField()
    checks = LiquidityCheckSerializer(many=True)


class AvailableCashSerializer(serializers.Serializer):
    amount = serializers.CharField(allow_null=True)
    status = serializers.CharField()
    reason = serializers.CharField()


class UpcomingPaymentsSerializer(serializers.Serializer):
    days = serializers.IntegerField()
    overdue_bills = serializers.CharField()
    bills_due = serializers.CharField()
    loan_instalments_due = serializers.CharField()
    total = serializers.CharField()
    percent_of_monthly_inflow = serializers.FloatField(allow_null=True)
    severity = serializers.CharField(allow_null=True)


class ProjectedMovementSerializer(serializers.Serializer):
    amount = serializers.CharField(allow_null=True)
    confidence = serializers.CharField(allow_null=True)
    reason = serializers.CharField(allow_blank=True)


class OverdueReceivablesSerializer(serializers.Serializer):
    amount = serializers.CharField()
    invoice_count = serializers.IntegerField()


class CashflowRescueSerializer(BasisSerializer):
    liquidity = LiquiditySerializer()
    available_cash = AvailableCashSerializer()
    upcoming_payments = UpcomingPaymentsSerializer()
    projected_net_movement = ProjectedMovementSerializer()
    overdue_receivables = OverdueReceivablesSerializer()
    counts = serializers.DictField(child=serializers.IntegerField())
    risks = RescueRiskSerializer(many=True)
    recommendations = RescueRecommendationSerializer(many=True)
    priority_method = serializers.DictField()


class CashflowRescueEnvelopeSerializer(serializers.Serializer):
    data = CashflowRescueSerializer()


class RescueRecommendationListEnvelopeSerializer(serializers.Serializer):
    data = RescueRecommendationSerializer(many=True)


class RescueRecommendationEnvelopeSerializer(serializers.Serializer):
    data = RescueRecommendationSerializer()


class BusinessStressEnvelopeSerializer(serializers.Serializer):
    data = BusinessStressSerializer()


class StressIndicatorListEnvelopeSerializer(serializers.Serializer):
    data = StressIndicatorSerializer(many=True)


class StressIndicatorEnvelopeSerializer(serializers.Serializer):
    data = StressIndicatorSerializer()
