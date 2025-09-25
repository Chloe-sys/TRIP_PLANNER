from django.urls import path
from . import views

urlpatterns = [
    path('plan-trip', views.plan_trip, name='plan-trip'),
    path('trips', views.list_trips, name='trips-list'),
    path('trips/<str:document_id>', views.trip_detail, name='trips-detail'),
    path('trips/<str:document_id>/pdf', views.trip_upload_pdf, name='trips-upload-pdf'),
]
