import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import districtBoundaries from "../data/ubDistrictBoundaries.json";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow });

const UB_CENTER = [47.9184, 106.9177];

export default function LocationPicker({ value, onChange, district }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const boundaryLayerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const map = L.map(containerRef.current).setView(value ? [value.lat, value.lng] : UB_CENTER, value ? 15 : 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(value ? [value.lat, value.lng] : UB_CENTER, { draggable: true }).addTo(map);
    marker.on("dragend", () => {
      const { lat, lng } = marker.getLatLng();
      onChangeRef.current({ lat, lng });
    });
    map.on("click", (e) => {
      marker.setLatLng(e.latlng);
      onChangeRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    markerRef.current = marker;
    mapRef.current = map;

    return () => map.remove();
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (boundaryLayerRef.current) {
      map.removeLayer(boundaryLayerRef.current);
      boundaryLayerRef.current = null;
    }

    const geojson = district && districtBoundaries[district];
    if (!geojson) return;

    const layer = L.geoJSON(geojson, {
      style: { color: "#6b4226", weight: 2, fill: true, fillOpacity: 0.05 },
      interactive: false,
    }).addTo(map);
    boundaryLayerRef.current = layer;
    map.fitBounds(layer.getBounds(), { padding: [16, 16] });
  }, [district]);

  return <div ref={containerRef} style={{ width: "100%", height: 220, borderRadius: 12, overflow: "hidden" }} />;
}
