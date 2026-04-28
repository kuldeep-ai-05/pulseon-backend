from django.db import models


class Facility(models.Model):
    unique_id = models.CharField(max_length=255, unique=True)
    source_url = models.TextField(blank=True, null=True)
    name = models.CharField(max_length=500)
    organization_type = models.CharField(max_length=100, blank=True, null=True)

    phone_numbers = models.JSONField(default=list, blank=True)
    email = models.CharField(max_length=255, blank=True, null=True)
    websites = models.JSONField(default=list, blank=True)
    officialWebsite = models.CharField(max_length=255, blank=True, null=True)

    yearEstablished = models.IntegerField(blank=True, null=True)
    acceptsVolunteers = models.BooleanField(default=False)

    facebookLink = models.TextField(blank=True, null=True)
    twitterLink = models.TextField(blank=True, null=True)
    linkedinLink = models.TextField(blank=True, null=True)
    instagramLink = models.TextField(blank=True, null=True)

    address_line1 = models.CharField(max_length=255, blank=True, null=True)
    address_line2 = models.CharField(max_length=255, blank=True, null=True)
    address_line3 = models.CharField(max_length=255, blank=True, null=True)
    address_city = models.CharField(max_length=255, blank=True, null=True)
    address_stateOrRegion = models.CharField(max_length=255, blank=True, null=True)
    address_zipOrPostcode = models.CharField(max_length=100, blank=True, null=True)
    address_country = models.CharField(max_length=255, blank=True, null=True)
    address_countryCode = models.CharField(max_length=10, blank=True, null=True)

    facilityTypeId = models.CharField(max_length=100, blank=True, null=True)
    operatorTypeId = models.CharField(max_length=100, blank=True, null=True)
    affiliationTypeIds = models.JSONField(default=list, blank=True)

    description = models.TextField(blank=True, null=True)
    area = models.IntegerField(blank=True, null=True)
    numberDoctors = models.IntegerField(blank=True, null=True)
    capacity = models.IntegerField(blank=True, null=True)

    countries = models.JSONField(default=list, blank=True)
    missionStatement = models.TextField(blank=True, null=True)
    organizationDescription = models.TextField(blank=True, null=True)

    specialties = models.JSONField(default=list, blank=True)
    procedure = models.JSONField(default=list, blank=True)
    equipment = models.JSONField(default=list, blank=True)
    capability = models.JSONField(default=list, blank=True)

    readiness_score = models.FloatField(blank=True, null=True)
    risk_level = models.CharField(max_length=50, blank=True, null=True)
    suspicious_capability_flag = models.BooleanField(default=False)
    verification_summary = models.JSONField(default=dict, blank=True)
    verified_claims = models.JSONField(default=list, blank=True)

    full_text = models.TextField(blank=True, null=True)
    latitude = models.FloatField(blank=True, null=True)
    longitude = models.FloatField(blank=True, null=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class MedicalDesert(models.Model):
    region = models.CharField(max_length=255, unique=True)
    country_code = models.CharField(max_length=10, default="GH")
    facility_count = models.IntegerField(default=0)
    avg_score = models.FloatField(default=0)
    critical_count = models.IntegerField(default=0)
    is_medical_desert = models.BooleanField(default=False)
    centroid_lat = models.FloatField(blank=True, null=True)
    centroid_lng = models.FloatField(blank=True, null=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["region"]

    def __str__(self):
        return self.region
