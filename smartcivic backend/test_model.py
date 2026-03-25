import tensorflow as tf

model = tf.keras.models.load_model("pothole_model.h5")
print("Model Loaded Successfully!")