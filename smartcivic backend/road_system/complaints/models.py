from django.db import models

class Complaint(models.Model):
    damage_type = models.CharField(max_length=100)
    location = models.CharField(max_length=200)
    image = models.ImageField(upload_to='uploads/')
    latitude = models.FloatField()
    longitude = models.FloatField()

    def __str__(self):
        return self.damage_type