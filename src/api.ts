import { RGB } from "./common";
import { Settings } from "./settings";

export interface OutputOptions {
    showLabels: boolean;
    fillFacets: boolean;
    showBorders: boolean;
    sizeMultiplier: number;
    fontSize: number;
    fontColor: string;
    borderColor: string;
    highlight: {
        enabled: boolean;
        colorIndex: number | null;
    };
}

export interface SaveGenerationPayload {
    settings: Settings;
    outputOptions: OutputOptions;
    svg: string;
    inputImageDataUrl: string;
    palette: RGB[];
}

export interface GenerationRecord {
    id: string;
    settings: Settings;
    outputOptions: OutputOptions;
    inputImagePath: string;
    outputs: string[];
    createdAt: number;
    palette: RGB[];
    palettePath?: string | null;
}

const JSON_HEADERS: HeadersInit = {
    "Content-Type": "application/json",
};

export async function saveGeneration(payload: SaveGenerationPayload): Promise<GenerationRecord> {
    const response = await fetch("/api/generations", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(payload),
    });

    if (!response.ok) {
        const message = await safeReadErrorMessage(response);
        throw new Error(message ?? "Failed to persist generation");
    }

    return response.json();
}

export async function fetchGeneration(id: string): Promise<GenerationRecord> {
    const response = await fetch(`/api/generations/${encodeURIComponent(id)}`);
    if (!response.ok) {
        const message = await safeReadErrorMessage(response);
        throw new Error(message ?? "Failed to load generation");
    }
    return response.json();
}

async function safeReadErrorMessage(response: Response): Promise<string | null> {
    try {
        const data = await response.json();
        if (typeof data?.message === "string") {
            return data.message;
        }
        return null;
    } catch (err) {
        return response.statusText || null;
    }
}
