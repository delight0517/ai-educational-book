'use client';

import { invoke } from '@tauri-apps/api/core';
import React, { useEffect, useState } from 'react';

type Place = {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
};

type Weather = {
  temperature_2m: number;
  weather_code: number;
  is_day: number;
  cloud_cover: number;
  utc_offset_seconds: number;
};

const PLACE_KEY = 'aieb.skyDesktop.place';

function savedPlace(): Place | null {
  try {
    const raw = localStorage.getItem(PLACE_KEY);
    return raw ? (JSON.parse(raw) as Place) : null;
  } catch {
    return null;
  }
}

function seasonFor(month: number, latitude: number): string {
  const m = latitude < 0 ? ((month + 5) % 12) + 1 : month;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

function makeSky(weather: Weather, latitude: number): string {
  const width = 1920;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('하늘 이미지를 만들 수 없습니다.');

  const localDate = new Date(Date.now() + weather.utc_offset_seconds * 1000);
  const hour = localDate.getUTCHours();
  const season = seasonFor(localDate.getUTCMonth() + 1, latitude);
  const day = weather.is_day === 1;
  const clear = weather.weather_code <= 1;
  const rainy = weather.weather_code >= 51 && weather.weather_code <= 82;
  const palettes: Record<string, [string, string, string]> = {
    spring: ['#76bfe9', '#d9eaff', '#ffe3c2'],
    summer: ['#2478bd', '#a8def2', '#ffd59a'],
    autumn: ['#566f9b', '#e4b992', '#f2c7a0'],
    winter: ['#233e6d', '#a9c5df', '#e4e8ef'],
  };
  const base = palettes[season]!;
  const top = !day ? '#09152e' : rainy ? '#46576b' : clear ? base[0] : '#6886a3';
  const middle = !day ? '#23385c' : rainy ? '#80909b' : base[1];
  const horizon = !day ? '#614b70' : rainy ? '#b1b7bb' : base[2];
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, top);
  gradient.addColorStop(0.63, middle);
  gradient.addColorStop(1, horizon);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  if (!day) {
    let seed = Math.round(weather.cloud_cover * 97 + latitude * 13 + hour * 19);
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 145; i += 1) {
      const x = random() * width;
      const y = random() * height * 0.72;
      context.fillStyle = `rgba(255,255,255,${0.25 + random() * 0.65})`;
      context.beginPath();
      context.arc(x, y, 1 + random() * 2.5, 0, Math.PI * 2);
      context.fill();
    }
    const moon = context.createRadialGradient(1510, 260, 8, 1510, 260, 100);
    moon.addColorStop(0, 'rgba(255,247,214,.95)');
    moon.addColorStop(0.3, 'rgba(255,235,190,.35)');
    moon.addColorStop(1, 'rgba(255,235,190,0)');
    context.fillStyle = moon;
    context.fillRect(1390, 140, 240, 240);
    context.fillStyle = '#fff4d2';
    context.beginPath();
    context.arc(1510, 260, 36, 0, Math.PI * 2);
    context.fill();
  } else {
    const sunY = hour < 10 ? 430 : hour > 16 ? 470 : 300;
    const glow = context.createRadialGradient(1430, sunY, 15, 1430, sunY, 270);
    glow.addColorStop(0, 'rgba(255,244,204,.92)');
    glow.addColorStop(0.18, 'rgba(255,223,160,.40)');
    glow.addColorStop(1, 'rgba(255,220,150,0)');
    context.fillStyle = glow;
    context.fillRect(1160, sunY - 270, 540, 540);
    context.fillStyle = rainy ? 'rgba(222,231,235,.68)' : 'rgba(255,246,213,.95)';
    context.beginPath();
    context.arc(1430, sunY, 45, 0, Math.PI * 2);
    context.fill();
  }

  if (weather.cloud_cover > 15 || !clear) {
    const cloudAlpha = Math.min(0.87, 0.24 + weather.cloud_cover / 150);
    const cloudColor = rainy ? `rgba(55,68,83,${cloudAlpha})` : `rgba(255,255,255,${cloudAlpha})`;
    const drawCloud = (x: number, y: number, scale: number) => {
      context.fillStyle = cloudColor;
      context.beginPath();
      context.ellipse(x, y, 160 * scale, 42 * scale, 0, 0, Math.PI * 2);
      context.ellipse(x - 62 * scale, y - 22 * scale, 58 * scale, 50 * scale, 0, 0, Math.PI * 2);
      context.ellipse(x + 8 * scale, y - 49 * scale, 76 * scale, 66 * scale, 0, 0, Math.PI * 2);
      context.ellipse(x + 82 * scale, y - 18 * scale, 63 * scale, 47 * scale, 0, 0, Math.PI * 2);
      context.fill();
    };
    drawCloud(380, 340, 1.1);
    drawCloud(1000, 470, 0.75);
    drawCloud(1680, 390, 0.9);
    if (rainy) {
      context.strokeStyle = 'rgba(225,240,255,.42)';
      context.lineWidth = 2;
      for (let i = 0; i < 90; i += 1) {
        const x = (i * 137) % width;
        const y = 480 + ((i * 83) % 470);
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - 13, y + 37);
        context.stroke();
      }
    }
  }

  const haze = context.createLinearGradient(0, 770, 0, height);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(1, 'rgba(255,238,218,.16)');
  context.fillStyle = haze;
  context.fillRect(0, 760, width, 320);
  return canvas.toDataURL('image/png').split(',')[1]!;
}

const SkyDesktopPanel: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [place, setPlace] = useState<Place | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => setPlace(savedPlace()), []);

  const choosePlace = (next: Place) => {
    setPlace(next);
    localStorage.setItem(PLACE_KEY, JSON.stringify(next));
    setResults([]);
    setStatus(`${next.name}, ${next.country} 위치를 저장했습니다.`);
  };

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    try {
      const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
      url.search = new URLSearchParams({
        name: query.trim(),
        count: '8',
        language: 'ko',
        format: 'json',
      }).toString();
      const response = await fetch(url);
      if (!response.ok) throw new Error('도시 검색에 실패했습니다.');
      const payload = (await response.json()) as { results?: Array<Record<string, unknown>> };
      const found = (payload.results ?? []).map((item) => ({
        name: String(item['name'] ?? ''),
        country: String(item['country'] ?? ''),
        latitude: Number(item['latitude']),
        longitude: Number(item['longitude']),
        timezone: String(item['timezone'] ?? 'auto'),
      }));
      setResults(found);
      if (found.length === 0) setStatus('도시를 찾지 못했습니다. 다른 이름으로 검색해 주세요.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '도시 검색에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setStatus('이 기기에서 위치 확인을 지원하지 않습니다. 도시 이름으로 검색해 주세요.');
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = {
          name: '현재 위치',
          country: '기기 위치',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'auto',
        };
        choosePlace(next);
        setBusy(false);
      },
      (error) => {
        setStatus(error.code === error.PERMISSION_DENIED
          ? '위치 권한이 거부됐습니다. 도시 이름으로 검색해 주세요.'
          : '위치를 가져오지 못했습니다. 도시 이름으로 검색해 주세요.');
        setBusy(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 30 * 60 * 1000 },
    );
  };

  const applySky = async () => {
    if (!place) {
      setStatus('먼저 도시를 검색하거나 현재 위치를 허용해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
      weatherUrl.search = new URLSearchParams({
        latitude: String(place.latitude),
        longitude: String(place.longitude),
        current: 'temperature_2m,weather_code,is_day,cloud_cover',
        timezone: 'auto',
        forecast_days: '1',
      }).toString();
      const response = await fetch(weatherUrl);
      if (!response.ok) throw new Error('무료 날씨 정보를 가져오지 못했습니다.');
      const payload = (await response.json()) as {
        current?: Weather;
        utc_offset_seconds?: number;
      };
      const current = payload.current;
      if (!current) throw new Error('현재 날씨 정보가 비어 있습니다.');
      const sky = makeSky({
        ...current,
        utc_offset_seconds: Number(payload.utc_offset_seconds ?? 0),
      }, place.latitude);
      await invoke('aieb_sky_set_wallpaper', {
        pngBase64: sky,
        latitude: place.latitude,
        longitude: place.longitude,
        timezone: place.timezone,
        locationName: `${place.name}, ${place.country}`,
      });
      setWeather(current);
      setStatus(`하늘 배경화면을 적용했습니다 · ${place.name}, ${place.country} · ${current.temperature_2m}°C`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '하늘 배경화면 적용에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='flex flex-col gap-5 p-4'>
      <div>
        <h2 className='text-lg font-semibold'>하늘 바탕화면</h2>
        <p className='mt-1 text-sm opacity-75'>
          지역 시간대와 계절, 현재 날씨를 담은 하늘을 Windows 바탕화면에 적용합니다.
        </p>
      </div>
      <div className='flex flex-wrap gap-2'>
        <input
          className='input input-bordered min-w-48 flex-1'
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') void search(); }}
          placeholder='도시 또는 국가 검색'
          aria-label='도시 또는 국가 검색'
        />
        <button className='btn btn-outline' disabled={busy || !query.trim()} onClick={() => void search()}>
          검색
        </button>
        <button className='btn btn-outline' disabled={busy} onClick={useCurrentLocation}>
          현재 위치 사용
        </button>
      </div>
      {results.length > 0 && (
        <div className='flex max-h-44 flex-col overflow-y-auto rounded-lg border border-base-content/15'>
          {results.map((result) => (
            <button
              key={`${result.latitude},${result.longitude}`}
              className='border-b border-base-content/10 px-3 py-2 text-left last:border-0 hover:bg-base-300'
              onClick={() => choosePlace(result)}
            >
              {result.name}, {result.country}
            </button>
          ))}
        </div>
      )}
      <div className='rounded-lg border border-base-content/15 p-3'>
        <div className='text-sm font-medium'>적용 위치</div>
        <div className='mt-1 text-sm opacity-80'>
          {place ? `${place.name}, ${place.country} · ${place.timezone}` : '아직 선택하지 않았습니다.'}
        </div>
        <button className='btn btn-primary mt-3' disabled={busy || !place} onClick={() => void applySky()}>
          {busy ? '하늘을 준비하는 중…' : '현재 하늘 적용'}
        </button>
      </div>
      {weather && (
        <div className='text-sm opacity-80'>
          현재 기온 {weather.temperature_2m}°C · 구름 {weather.cloud_cover}% · 기상 코드 {weather.weather_code}
        </div>
      )}
      {status && <div role='status' className='text-sm'>{status}</div>}
      <p className='text-xs opacity-60'>
        날씨 자료: Open-Meteo (무료 비상업 API). 도시 검색 또는 위치 권한 허용 전에는 위치를 전송하지 않습니다.
      </p>
    </div>
  );
};

export default SkyDesktopPanel;
