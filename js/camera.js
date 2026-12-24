// Webcam and MediaPipe hand tracking.
const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/** Start the camera and call onHands(hands) for every new video frame. */
export async function startCamera(video, onHands) {
  const { FilesetResolver, HandLandmarker } = await import(`${VISION}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
  const tracker = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
  try {
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    stream.getTracks().forEach((t) => t.stop());
    throw error;
  }

  let lastTime = -1;
  const loop = () => {
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const found = tracker.detectForVideo(video, performance.now());
      onHands(found.landmarks.map((image, i) => ({
        image,
        world: found.worldLandmarks[i],
        handedness: found.handedness[i][0].categoryName,
      })));
    }
    requestAnimationFrame(loop);
  };
  loop();
}
