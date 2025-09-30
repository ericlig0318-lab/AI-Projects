/* tslint:disable */
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {GoogleGenAI, Modality} from '@google/genai';

// Fix: Define and use AIStudio interface for window.aistudio to resolve type conflict.
// Define the aistudio property on the window object for TypeScript
declare global {
  interface AIStudio {
    openSelectKey: () => Promise<void>;
  }
  interface Window {
    aistudio?: AIStudio;
  }
}

async function openApiKeyDialog() {
  if (window.aistudio?.openSelectKey) {
    await window.aistudio.openSelectKey();
  } else {
    // This provides a fallback for environments where the dialog isn't available
    showStatusError(
      'API key selection is not available. Please configure the API_KEY environment variable.',
    );
  }
}

const statusEl = document.querySelector('#status') as HTMLDivElement;
const fixedPrompt =
  'The central figure, extracted from the uploaded image, is rendered in full, vibrant photorealistic color and sharp detail. They are dramatically lit to powerfully stand out. The background is an intricately detailed, multi-panel, black and white comic strip, entirely wordless and filled with humorous, exaggerated narratives directly featuring the central figure. These comic panels should not only depict the subject in funny, light-hearted, or slightly absurd scenarios, but also seamlessly integrate the central figure into the surrounding comic world. The colorful main subject should appear as if they are an integral part of this dynamic, monochromatic comic reality, perhaps "stepping out" or "frozen within" a specific comic panel, with their pose and expression directly interacting with the surrounding black and white narrative. The comic panels are drawn in a classic, high-contrast comic book style with bold lines, and creatively arranged to create a cohesive and engaging narrative backdrop, strongly linking the vibrant figure to the detailed monochrome comic environment';

async function editImage(
  base64ImageData: string,
  mimeType: string,
  apiKey: string,
) {
  const ai = new GoogleGenAI({apiKey});

  const imagePart = {
    inlineData: {
      data: base64ImageData,
      mimeType: mimeType,
    },
  };

  const textPart = {
    text: fixedPrompt,
  };

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash-image-preview',
    contents: {
      parts: [imagePart, textPart],
    },
    config: {
      responseModalities: [Modality.IMAGE, Modality.TEXT],
    },
  });

  let foundImage = false;
  for (const part of response.candidates[0].content.parts) {
    if (part.inlineData) {
      const base64ImageBytes = part.inlineData.data;
      const imageMimeType = part.inlineData.mimeType;
      const imageUrl = `data:${imageMimeType};base64,${base64ImageBytes}`;
      outputImage.src = imageUrl;
      outputImage.style.display = 'block';
      foundImage = true;
      break;
    }
  }

  if (!foundImage) {
    throw new Error(
      'No images were generated. The prompt may have been blocked.',
    );
  }
}

// --- DOM Element Selection ---
const imageUploadEl = document.querySelector(
  '#image-upload',
) as HTMLInputElement;
const imageUploadLabel = document.querySelector(
  '#image-upload-label',
) as HTMLLabelElement;
const previewImageEl = document.querySelector(
  '#preview-image',
) as HTMLImageElement;
const previewPlaceholderEl = document.querySelector(
  '#preview-placeholder',
) as HTMLSpanElement;
const generateButton = document.querySelector(
  '#generate-button',
) as HTMLButtonElement;
const outputImage = document.querySelector('#output-image') as HTMLImageElement;

// --- State Variables ---
let uploadedImage: {base64: string; mimeType: string} | null = null;

// --- Event Listeners ---
imageUploadEl.addEventListener('change', async () => {
  const file = imageUploadEl.files?.[0];
  if (!file) {
    uploadedImage = null;
    generateButton.disabled = true;
    previewImageEl.src = '';
    previewImageEl.classList.add('hidden');
    previewPlaceholderEl.classList.remove('hidden');
    return;
  }

  // Show preview
  previewImageEl.src = URL.createObjectURL(file);
  previewImageEl.classList.remove('hidden');
  previewPlaceholderEl.classList.add('hidden');

  // Convert to base64
  const reader = new FileReader();
  reader.onloadend = () => {
    const dataUrl = reader.result as string;
    const [header, base64] = dataUrl.split(',', 2);
    if (!base64) {
      showStatusError('Could not read the uploaded image. Please try again.');
      return;
    }
    const mimeType = header.match(/:(.*?);/)?.[1] || 'image/jpeg';
    uploadedImage = {base64, mimeType};
    generateButton.disabled = false;
    statusEl.innerText = '';
  };
  reader.onerror = () => {
    showStatusError('Error reading file. Please try a different image.');
    uploadedImage = null;
    generateButton.disabled = true;
  };
  reader.readAsDataURL(file);
});

generateButton.addEventListener('click', () => {
  if (!uploadedImage) {
    showStatusError('Please upload an image to generate your comic.');
    return;
  }
  generate();
});

// --- Functions ---
function showStatusError(message: string) {
  statusEl.innerHTML = `<span class="text-red-400">${message}</span>`;
}

function setControlsDisabled(disabled: boolean) {
  generateButton.disabled = disabled;
  imageUploadEl.disabled = disabled;
  // Toggle cursor style for the label to indicate disabled state
  imageUploadLabel.style.cursor = disabled ? 'not-allowed' : 'pointer';
  imageUploadLabel.classList.toggle('opacity-50', disabled);
}

async function generate() {
  if (!uploadedImage) return;

  const apiKey = process.env.API_KEY;

  if (!apiKey) {
    showStatusError('API key is not configured. Please add your API key.');
    await openApiKeyDialog();
    return;
  }

  statusEl.innerText = 'Generating your comic...';
  outputImage.style.display = 'none';
  setControlsDisabled(true);

  try {
    await editImage(uploadedImage.base64, uploadedImage.mimeType, apiKey);
    statusEl.innerText = 'Your comic persona is ready!';
  } catch (e) {
    console.error('Image generation failed:', e);
    const errorMessage =
      e instanceof Error ? e.message : 'An unknown error occurred.';

    let userFriendlyMessage = `Error: ${errorMessage}`;
    let shouldOpenDialog = false;

    if (typeof errorMessage === 'string') {
      if (errorMessage.includes('Requested entity was not found.')) {
        userFriendlyMessage =
          'Model not found. This can be caused by an invalid API key or permission issues. Please check your API key.';
        shouldOpenDialog = true;
      } else if (
        errorMessage.includes('API_KEY_INVALID') ||
        errorMessage.includes('API key not valid') ||
        errorMessage.toLowerCase().includes('permission denied')
      ) {
        userFriendlyMessage =
          'Your API key is invalid. Please add a valid API key.';
        shouldOpenDialog = true;
      }
    }

    showStatusError(userFriendlyMessage);

    if (shouldOpenDialog) {
      await openApiKeyDialog();
    }
  } finally {
    setControlsDisabled(false);
  }
}
