from django.urls import path
from .views import (
    FacilityListView,
    FacilityDetailView,
    MedicalDesertListView,
    LocationMapView,
    RegionMapView,
    RegionPolygonMapView,
)

urlpatterns = [
    path("", FacilityListView.as_view(), name="facility-list"),
    path("deserts/", MedicalDesertListView.as_view(), name="desert-list"),
    path("locations/map/", LocationMapView.as_view(), name="location-map"),
    path("regions/map/", RegionMapView.as_view(), name="region-map"),
    path("regions/polygons/", RegionPolygonMapView.as_view(), name="region-polygon-map"),
    path("<str:unique_id>/", FacilityDetailView.as_view(), name="facility-detail"),
]
