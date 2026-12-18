import { env } from "../config/env.js";

export interface WeatherSummary {
  city: string;
  temperatureC: number;
  condition: string;
  humidity: number;
  windSpeedKmh: number;
}

export async function runWeatherTool(params: Record<string, unknown>): Promise<WeatherSummary> {
  const city = String(params.city ?? "Delhi").trim();
  const apiKey = env.OPENWEATHER_API_KEY?.trim();

  if (!apiKey) {
    // Open-Meteo geocoding + forecast fallback works without an API key.
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!geoRes.ok) {
      throw new Error(`Geocoding failed with ${geoRes.status}`);
    }
    const geoData = (await geoRes.json()) as {
      results?: Array<{ name: string; latitude: number; longitude: number }>;
    };
    const match = geoData.results?.[0];
    if (!match) {
      throw new Error(`City not found: ${city}`);
    }

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${match.latitude}&longitude=${match.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!wxRes.ok) {
      throw new Error(`Open-Meteo returned ${wxRes.status}`);
    }
    const wxData = (await wxRes.json()) as {
      current?: { temperature_2m: number; relative_humidity_2m: number; wind_speed_10m: number };
    };

    return {
      city: match.name,
      temperatureC: wxData.current?.temperature_2m ?? 0,
      condition: "Live forecast (Open-Meteo)",
      humidity: wxData.current?.relative_humidity_2m ?? 0,
      windSpeedKmh: wxData.current?.wind_speed_10m ?? 0,
    };
  }

  const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&units=metric&appid=${apiKey}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`OpenWeather returned ${res.status}`);
  }
  const data = (await res.json()) as {
    name: string;
    main: { temp: number; humidity: number };
    weather: Array<{ description: string }>;
    wind: { speed: number };
  };

  return {
    city: data.name,
    temperatureC: data.main.temp,
    condition: data.weather[0]?.description ?? "unknown",
    humidity: data.main.humidity,
    windSpeedKmh: Number((data.wind.speed * 3.6).toFixed(1)),
  };
}
