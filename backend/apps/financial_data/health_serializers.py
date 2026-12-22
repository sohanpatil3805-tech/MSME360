"""Response shape of the financial health endpoint, used for the OpenAPI docs."""

from rest_framework import serializers


class EvidenceSerializer(serializers.Serializer):
    label = serializers.CharField()
    value = serializers.JSONField()
    unit = serializers.CharField()


class HealthMetricSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    status = serializers.CharField()
    value = serializers.FloatField(allow_null=True)
    unit = serializers.CharField()
    score = serializers.FloatField(allow_null=True)
    weight_percent = serializers.FloatField()
    scores_zero_at = serializers.FloatField()
    scores_full_at = serializers.FloatField()
    formula = serializers.CharField()
    explanation = serializers.CharField()
    points = serializers.FloatField(allow_null=True)
    max_points = serializers.FloatField(allow_null=True)
    evidence = EvidenceSerializer(many=True)


class HealthComponentSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    status = serializers.CharField()
    score = serializers.FloatField(allow_null=True)
    weight_percent = serializers.FloatField()
    effective_weight_percent = serializers.FloatField(allow_null=True)
    contribution = serializers.FloatField(allow_null=True)
    evidence_percent = serializers.FloatField()
    metrics = HealthMetricSerializer(many=True)


class HealthFactorSerializer(serializers.Serializer):
    metric = serializers.CharField()
    component = serializers.CharField()
    title = serializers.CharField()
    score = serializers.FloatField()
    points = serializers.FloatField(allow_null=True)
    max_points = serializers.FloatField(allow_null=True)
    explanation = serializers.CharField()
    evidence = EvidenceSerializer(many=True)


class RiskPeriodSerializer(serializers.Serializer):
    date_from = serializers.DateField(allow_null=True)
    date_to = serializers.DateField(allow_null=True)


class HealthRiskSerializer(serializers.Serializer):
    code = serializers.CharField()
    title = serializers.CharField()
    severity = serializers.CharField()
    component = serializers.CharField()
    explanation = serializers.CharField()
    evidence = EvidenceSerializer(many=True)
    period = RiskPeriodSerializer()
    suggested_action = serializers.CharField()


class HealthRecommendationSerializer(serializers.Serializer):
    code = serializers.CharField()
    title = serializers.CharField()
    component = serializers.CharField()
    priority = serializers.CharField()
    explanation = serializers.CharField()
    evidence = EvidenceSerializer(many=True)
    suggested_action = serializers.CharField()
    points_available = serializers.FloatField(allow_null=True)


class MissingInformationSerializer(serializers.Serializer):
    component = serializers.CharField()
    metric = serializers.CharField()
    title = serializers.CharField()
    reason = serializers.CharField()


class DataCompletenessSerializer(serializers.Serializer):
    percent = serializers.FloatField()
    months_recorded = serializers.IntegerField()
    months_expected = serializers.IntegerField()
    records_checked = serializers.IntegerField()
    customer_invoices = serializers.IntegerField()
    supplier_invoices = serializers.IntegerField()
    loans = serializers.IntegerField()
    missing_information = MissingInformationSerializer(many=True)


class AssessmentPeriodSerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    balances_as_of = serializers.DateField()


class ScoreScaleSerializer(serializers.Serializer):
    min = serializers.IntegerField()
    max = serializers.IntegerField()


class HealthCategorySerializer(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()


class HealthBandSerializer(HealthCategorySerializer):
    minimum = serializers.FloatField()


class ScoreRangeSerializer(serializers.Serializer):
    lowest = serializers.FloatField()
    highest = serializers.FloatField()


class FinancialHealthSerializer(serializers.Serializer):
    currency = serializers.CharField()
    status = serializers.ChoiceField(choices=["READY", "INSUFFICIENT_DATA"])
    overall_score = serializers.FloatField(allow_null=True)
    score_scale = ScoreScaleSerializer()
    score_range = ScoreRangeSerializer(allow_null=True)
    category = HealthCategorySerializer()
    category_bands = HealthBandSerializer(many=True)
    summary = serializers.CharField()
    withheld_reasons = serializers.ListField(child=serializers.CharField())
    confidence = serializers.CharField()
    components = HealthComponentSerializer(many=True)
    positive_factors = HealthFactorSerializer(many=True)
    negative_factors = HealthFactorSerializer(many=True)
    risk_indicators = HealthRiskSerializer(many=True)
    recommendations = HealthRecommendationSerializer(many=True)
    data_completeness = DataCompletenessSerializer()
    assessment_period = AssessmentPeriodSerializer()
    limitations = serializers.ListField(child=serializers.CharField())
    engine_version = serializers.CharField()
    config_version = serializers.CharField()
    input_fingerprint = serializers.CharField()
    calculated_at = serializers.DateTimeField()


class FinancialHealthEnvelopeSerializer(serializers.Serializer):
    success = serializers.BooleanField()
    data = FinancialHealthSerializer()
    meta = serializers.DictField()
