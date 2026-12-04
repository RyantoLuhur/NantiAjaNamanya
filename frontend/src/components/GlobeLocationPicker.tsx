import { useMemo, useState, type FormEvent } from "react";
import { GLOBE_LOCATIONS, InteractiveGlobe } from "./InteractiveGlobe";

interface GlobeLocationPickerProps {
  location: string;
  onChange: (nextLocation: string) => void;
}

const PRESETS = ["Worldwide", "Remote", "London", "Singapore"];

export function GlobeLocationPicker({ location, onChange }: GlobeLocationPickerProps) {
  const [query, setQuery] = useState("");

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRESETS;
    const matchedCities = GLOBE_LOCATIONS.filter(
      (loc) =>
        loc.name.toLowerCase().includes(q) || loc.region.toLowerCase().includes(q)
    ).map((loc) => loc.name);
    const matchedPresets = PRESETS.filter((p) => p.toLowerCase().includes(q));
    return Array.from(new Set([...matchedPresets, ...matchedCities])).slice(0, 6);
  }, [query]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    const exactMatch =
      PRESETS.find((p) => p.toLowerCase() === trimmed.toLowerCase()) ||
      GLOBE_LOCATIONS.find((l) => l.name.toLowerCase() === trimmed.toLowerCase())?.name;
    onChange(exactMatch ?? trimmed);
  };

  return (
    <div className="globe-location-picker">
      <div className="globe-picker-controls">
        <form className="globe-search-bar" onSubmit={handleSubmit} role="search" aria-label="Filter sample location">
          <span className="globe-search-icon" aria-hidden="true">⌕</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search city, region, or Remote..."
            aria-label="Search city, region, or Remote"
          />
          {query && (
            <button
              type="button"
              className="globe-search-clear"
              aria-label="Clear location search"
              onClick={() => setQuery("")}
            >
              ×
            </button>
          )}
        </form>
        <div className="globe-location-chips" role="group" aria-label="Quick location options">
          {suggestions.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={location.toLowerCase() === item.toLowerCase()}
              onClick={() => {
                onChange(item);
                setQuery("");
              }}
            >
              {item}
            </button>
          ))}
        </div>
        <p className="globe-picker-status">
          Active location: <strong>{location}</strong>
        </p>
      </div>
      <div className="globe-picker-canvas">
        <InteractiveGlobe
          variant="picker"
          selectedLocation={location}
          highlightedQuery={query}
          onSelectLocation={(name) => {
            onChange(name);
            setQuery("");
          }}
        />
      </div>
    </div>
  );
}
