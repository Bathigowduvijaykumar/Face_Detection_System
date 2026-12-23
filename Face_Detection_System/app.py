
import base64
import binascii
import logging

import cv2
import numpy as np

from flask import Flask, render_template, request, jsonify
from werkzeug.exceptions import RequestEntityTooLarge


app = Flask(__name__)

# Maximum uploaded request size: 10 MB
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

logging.basicConfig(level=logging.INFO)

# Load the OpenCV face detection model
cascade_path = (
    cv2.data.haarcascades
    + "haarcascade_frontalface_default.xml"
)

face_detector = cv2.CascadeClassifier(cascade_path)

if face_detector.empty():
    raise RuntimeError("Face detection model could not be loaded.")


def detect_faces(image):
    """
    Detect faces in an image and draw rectangles.
    Returns processed image and face count.
    """

    if image is None or image.size == 0:
        raise ValueError("Invalid image.")

    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)

    gray = cv2.equalizeHist(gray)

    faces = face_detector.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=5,
        minSize=(30, 30)
    )

    result = image.copy()

    for x, y, width, height in faces:

        cv2.rectangle(
            result,
            (x, y),
            (x + width, y + height),
            (0, 255, 0),
            3
        )

        cv2.putText(
            result,
            "Face",
            (x, max(y - 10, 20)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            (0, 255, 0),
            2
        )

    return result, len(faces)


def encode_image(image):
    """Convert OpenCV image into a browser-displayable data URL."""

    success, buffer = cv2.imencode(
        ".jpg",
        image,
        [cv2.IMWRITE_JPEG_QUALITY, 85]
    )

    if not success:
        raise ValueError("Unable to encode processed image.")

    encoded = base64.b64encode(
        buffer.tobytes()
    ).decode("utf-8")

    return "data:image/jpeg;base64," + encoded


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/detect", methods=["POST"])
def detect():

    if "image" not in request.files:
        return jsonify({
            "success": False,
            "error": "Please select an image."
        }), 400

    uploaded_file = request.files["image"]

    if not uploaded_file.filename:
        return jsonify({
            "success": False,
            "error": "No image selected."
        }), 400

    try:

        image_bytes = uploaded_file.read()

        if not image_bytes:
            return jsonify({
                "success": False,
                "error": "The uploaded file is empty."
            }), 400

        image_array = np.frombuffer(
            image_bytes,
            dtype=np.uint8
        )

        image = cv2.imdecode(
            image_array,
            cv2.IMREAD_COLOR
        )

        if image is None:
            return jsonify({
                "success": False,
                "error": "Invalid image. Upload JPG, PNG or WEBP."
            }), 400

        processed_image, count = detect_faces(image)

        return jsonify({
            "success": True,
            "face_count": count,
            "image": encode_image(processed_image)
        })

    except Exception:
        app.logger.exception("Image detection error")

        return jsonify({
            "success": False,
            "error": "Unable to process the uploaded image."
        }), 500


@app.route("/detect_frame", methods=["POST"])
def detect_frame():

    data = request.get_json(silent=True)

    if not data or not isinstance(data.get("frame"), str):
        return jsonify({
            "success": False,
            "error": "No webcam frame received."
        }), 400

    try:

        frame_data = data["frame"]

        if "," not in frame_data:
            raise ValueError("Invalid frame format.")

        header, encoded_data = frame_data.split(",", 1)

        if header != "data:image/jpeg;base64":
            raise ValueError("Unsupported frame format.")

        frame_bytes = base64.b64decode(
            encoded_data,
            validate=True
        )

        if not frame_bytes or len(frame_bytes) > 2 * 1024 * 1024:
            raise ValueError("Invalid or oversized webcam frame.")

        frame_array = np.frombuffer(
            frame_bytes,
            dtype=np.uint8
        )

        image = cv2.imdecode(
            frame_array,
            cv2.IMREAD_COLOR
        )

        if image is None:
            raise ValueError("Unable to decode webcam frame.")

        processed_image, count = detect_faces(image)

        return jsonify({
            "success": True,
            "face_count": count,
            "image": encode_image(processed_image)
        })

    except (ValueError, binascii.Error):
        return jsonify({
            "success": False,
            "error": "Invalid webcam frame."
        }), 400

    except Exception:
        app.logger.exception("Webcam detection error")

        return jsonify({
            "success": False,
            "error": "Webcam processing failed."
        }), 500


@app.errorhandler(RequestEntityTooLarge)
def handle_large_file(error):

    return jsonify({
        "success": False,
        "error": "File too large. Maximum allowed size is 10 MB."
    }), 413


@app.errorhandler(404)
def page_not_found(error):

    return jsonify({
        "success": False,
        "error": "Requested page not found."
    }), 404


if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=False,
        threaded=True
    )
