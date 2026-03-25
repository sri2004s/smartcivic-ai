import os
import numpy as np
import tensorflow as tf
from django.shortcuts import render
from django.conf import settings
from tensorflow.keras.preprocessing import image

# Load model once when server starts
MODEL_PATH = os.path.join(settings.BASE_DIR.parent, 'pothole_model.h5')
model = tf.keras.models.load_model(MODEL_PATH)

def home(request):
    result = None

    if request.method == "POST" and request.FILES.get("image"):
        img_file = request.FILES["image"]

        media_path = os.path.join(settings.BASE_DIR, "media")
        os.makedirs(media_path, exist_ok=True)

        file_path = os.path.join(media_path, img_file.name)

        with open(file_path, "wb+") as f:
            for chunk in img_file.chunks():
                f.write(chunk)

        img = image.load_img(file_path, target_size=(128, 128))
        img_array = image.img_to_array(img)
        img_array = np.expand_dims(img_array, axis=0)
        img_array = img_array / 255.0

        prediction = model.predict(img_array)

        if prediction[0][0] > 0.5:
            result = "🚨 Pothole Detected"
        else:
            result = "✅ Normal Road"

    return render(request, "home.html", {"result": result})