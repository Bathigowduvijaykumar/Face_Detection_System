
const imageInput = document.getElementById("imageInput");
const detectButton = document.getElementById("detectButton");

const resultImage = document.getElementById("resultImage");
const faceCount = document.getElementById("faceCount");
const uploadStatus = document.getElementById("uploadStatus");

const video = document.getElementById("webcam");
const canvas = document.getElementById("canvas");

const liveResult = document.getElementById("liveResult");
const liveFaceCount = document.getElementById("liveFaceCount");

const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");

const cameraStatus = document.getElementById("cameraStatus");
const cameraPlaceholder = document.getElementById("cameraPlaceholder");

let cameraStream = null;
let detectionInterval = null;
let processing = false;
let cameraSession = 0;


// DISPLAY SELECTED IMAGE NAME

imageInput.addEventListener("change", function () {

    const file = this.files[0];

    document.getElementById("fileName").textContent =
        file ? file.name : "No image selected";

    resultImage.hidden = true;
    faceCount.textContent = "0";
    uploadStatus.textContent = "";

});


// IMAGE FACE DETECTION

async function detectImage() {

    const file = imageInput.files[0];

    if (!file) {
        uploadStatus.textContent = "Please select an image first.";
        return;
    }

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
        uploadStatus.textContent = "Please select a JPG, PNG or WEBP image.";
        return;
    }

    if (file.size > 10 * 1024 * 1024) {
        uploadStatus.textContent = "Image must be smaller than 10 MB.";
        return;
    }

    const formData = new FormData();

    formData.append("image", file);

    detectButton.disabled = true;
    uploadStatus.textContent = "Detecting faces...";
    resultImage.hidden = true;
    faceCount.textContent = "0";

    try {

        const response = await fetch("/detect", {
            method: "POST",
            body: formData
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.error || "Detection failed.");
        }

        resultImage.src = data.image;
        resultImage.hidden = false;

        faceCount.textContent = data.face_count;

        uploadStatus.textContent =
            "Face detection completed successfully!";

    } catch (error) {

        uploadStatus.textContent =
            error.message || "Something went wrong.";

    } finally {

        detectButton.disabled = false;

    }

}


// START WEBCAM

async function startCamera() {

    if (cameraStream) {
        return;
    }

    if (!navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia) {

        cameraStatus.textContent =
            "Your browser does not support webcam access. Use Chrome or Edge.";

        return;
    }

    const session = ++cameraSession;

    startButton.disabled = true;
    cameraStatus.textContent = "Requesting camera permission...";

    try {

        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: { ideal: 640 },
                height: { ideal: 480 },
                facingMode: "user"
            },
            audio: false
        });

        // Ignore a camera request that was stopped while permission was pending.
        if (session !== cameraSession) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }

        cameraStream = stream;

        video.srcObject = stream;

        await video.play();

        if (session !== cameraSession) {
            return;
        }

        cameraPlaceholder.hidden = true;
        liveResult.hidden = true;

        stopButton.disabled = false;

        cameraStatus.textContent = "Camera started successfully.";

        detectionInterval = setInterval(
            processFrame,
            500
        );

    } catch (error) {

        if (session === cameraSession) {

            cameraStatus.textContent =
                "Camera error: " + error.message;

            stopCamera();

        }

    }

}


// PROCESS WEBCAM FRAME

async function processFrame() {

    if (!cameraStream || processing) {
        return;
    }

    if (!video.videoWidth || !video.videoHeight) {
        return;
    }

    processing = true;

    const session = cameraSession;

    try {

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const context = canvas.getContext("2d");

        context.drawImage(
            video,
            0,
            0,
            canvas.width,
            canvas.height
        );

        const frame = canvas.toDataURL(
            "image/jpeg",
            0.7
        );

        const response = await fetch("/detect_frame", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                frame: frame
            })

        });

        const data = await response.json();

        if (session !== cameraSession) {
            return;
        }

        if (!response.ok || !data.success) {
            throw new Error(data.error || "Detection failed.");
        }

        liveResult.src = data.image;
        liveResult.hidden = false;

        liveFaceCount.textContent = data.face_count;

    } catch (error) {

        if (session === cameraSession) {

            cameraStatus.textContent =
                error.message || "Webcam detection error.";

        }

    } finally {

        processing = false;

    }

}


// STOP WEBCAM

function stopCamera() {

    // Invalidate pending webcam requests.
    cameraSession++;

    if (detectionInterval !== null) {

        clearInterval(detectionInterval);

        detectionInterval = null;

    }

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => {
            track.stop();
        });

        cameraStream = null;

    }

    video.pause();
    video.srcObject = null;

    liveResult.src = "";
    liveResult.hidden = true;

    liveFaceCount.textContent = "0";

    cameraPlaceholder.hidden = false;

    cameraStatus.textContent = "Camera stopped.";

    startButton.disabled = false;
    stopButton.disabled = true;

}


// BUTTON EVENTS

detectButton.addEventListener("click", detectImage);

startButton.addEventListener("click", startCamera);

stopButton.addEventListener("click", stopCamera);


// STOP CAMERA WHEN PAGE IS CLOSED

window.addEventListener("pagehide", stopCamera);
