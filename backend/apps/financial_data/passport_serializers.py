"""Response shape of the credit passport endpoint, used for the OpenAPI docs."""

from rest_framework import serializers

from apps.financial_data.health_serializers import EvidenceSerializer, FinancialHealthSerializer


class CodeLabelSerializer(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()


class ProfileCompletenessSerializer(serializers.Serializer):
    percent = serializers.IntegerField()
    missing_fields = serializers.ListField(child=serializers.CharField())


class PassportProfileSerializer(serializers.Serializer):
    business_name = serializers.CharField()
    business_code = serializers.CharField()
    business_type = serializers.CharField()
    industry = serializers.CharField()
    registration_type = serializers.CharField()
    gstin_recorded = serializers.BooleanField()
    pan_recorded = serializers.BooleanField()
    city = serializers.CharField(allow_null=True)
    state = serializers.CharField(allow_null=True)
    country = serializers.CharField(allow_null=True)
    establishment_date = serializers.DateField(allow_null=True)
    years_operating = serializers.IntegerField(allow_null=True)
    annual_turnover_range = serializers.CharField(allow_null=True)
    employee_count_range = serializers.CharField(allow_null=True)
    is_fictional = serializers.BooleanField()
    completeness = ProfileCompletenessSerializer()


class PassportMonthSerializer(serializers.Serializer):
    period = serializers.CharField()
    revenue = serializers.CharField()
    expenses = serializers.CharField()
    inflow = serializers.CharField()
    outflow = serializers.CharField()
    net_cash_flow = serializers.CharField()


class PassportAgeingSerializer(serializers.Serializer):
    bucket = serializers.CharField()
    amount = serializers.CharField()
    count = serializers.IntegerField()


class PassportInvoicesSerializer(serializers.Serializer):
    invoice_count = serializers.IntegerField()
    open_invoice_count = serializers.IntegerField()
    total_billed = serializers.CharField()
    outstanding = serializers.CharField()
    overdue = serializers.CharField()
    status_counts = serializers.DictField(child=serializers.IntegerField())
    ageing = PassportAgeingSerializer(many=True)


class PassportLoansSerializer(serializers.Serializer):
    loan_count = serializers.IntegerField()
    open_loan_count = serializers.IntegerField()
    outstanding = serializers.CharField(allow_null=True)
    loans_without_balance = serializers.IntegerField()
    status_counts = serializers.DictField(child=serializers.IntegerField())


class PassportSummarySerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    balances_as_of = serializers.DateField()
    transaction_count = serializers.IntegerField()
    months_with_data = serializers.IntegerField()
    revenue = serializers.CharField(allow_null=True)
    expenses = serializers.CharField(allow_null=True)
    average_monthly_revenue = serializers.CharField(allow_null=True)
    average_monthly_expenses = serializers.CharField(allow_null=True)
    cash_inflow = serializers.CharField(allow_null=True)
    cash_outflow = serializers.CharField(allow_null=True)
    net_cash_movement = serializers.CharField(allow_null=True)
    monthly_series = PassportMonthSerializer(many=True)
    receivables = PassportInvoicesSerializer(allow_null=True)
    payables = PassportInvoicesSerializer(allow_null=True)
    loans = PassportLoansSerializer(allow_null=True)
    notes = serializers.ListField(child=serializers.CharField())


class PassportPeriodSerializer(serializers.Serializer):
    date_from = serializers.DateField(allow_null=True)
    date_to = serializers.DateField()


class PassportEvidenceSerializer(serializers.Serializer):
    key = serializers.CharField()
    title = serializers.CharField()
    source = serializers.CharField()
    period = PassportPeriodSerializer()
    availability = serializers.ChoiceField(choices=["AVAILABLE", "PARTIAL", "UNAVAILABLE"])
    summary = serializers.CharField()
    relevance = serializers.CharField()
    figures = EvidenceSerializer(many=True)


class CreditPassportSerializer(serializers.Serializer):
    currency = serializers.CharField()
    profile_status = CodeLabelSerializer()
    business_profile = PassportProfileSerializer()
    financial_summary = PassportSummarySerializer()
    financial_health = FinancialHealthSerializer()
    indicator_kinds = serializers.DictField(child=serializers.CharField())
    evidence = PassportEvidenceSerializer(many=True)
    disclaimer = serializers.CharField()
    generated_at = serializers.DateTimeField()


class CreditPassportEnvelopeSerializer(serializers.Serializer):
    success = serializers.BooleanField()
    data = CreditPassportSerializer()
    meta = serializers.DictField()
