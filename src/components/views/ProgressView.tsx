import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../hooks/useAuth.ts';
import { useTopics } from '../../hooks/useTopics.ts';
import { ViewKey } from '../../lib/types.ts';

interface ProgressViewProps {
  onNavigate: (view: ViewKey) => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({ onNavigate }) => {
  const { user, profile, updateProfile } = useAuth();
  const { adaptEstimates } = useTopics();
  const userId = user?.id || '';

  const [hoveredTip, setHoveredTip] = useState<string>(
    'Tap a tile for details. Brighter means better known.'
  );

  const { data: progress, isLoading } = useQuery({
    queryKey: ['progress', userId],
    queryFn: () => api.getProgress(userId),
    enabled: Boolean(userId),
  });

  if (isLoading || !progress) {
    return (
      <div>
        <h1 className="title">Progress</h1>
        <p className="sub">Calculating readiness and study insights...</p>
      </div>
    );
  }

  if (progress.mosaic.length === 0) {
    return (
      <div>
        <h1 className="title">Progress</h1>
        <div className="grp" style={{ marginTop: '22px' }}>
          <div className="row" style={{ padding: '20px 16px', flexWrap: 'wrap' }}>
            <span className="mute" style={{ flex: 1 }}>
              Your score, syllabus map and best hours appear here once you add topics and study.
            </span>
            <button className="btn" onClick={() => onNavigate('plan')}>
              Add topics
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { pace, mastery, consistency, score, hours, slowest_topic, mosaic } = progress;

  const measures = [
    { value: pace, name: 'Pace', hint: 'Study a topic to unlock' },
    { value: mastery, name: 'Mastery', hint: 'Rate or quiz to unlock' },
    { value: consistency, name: 'Consistency', hint: 'Study 1 day to unlock' },
  ];

  const activeMeasuresCount = measures.filter((m) => m.value !== null).length;

  // Best hours calculations
  const maxHourValue = Math.max(1, ...hours);
  const topHourIndices = hours
    .map((val, idx) => [val, idx] as [number, number])
    .sort((a, b) => b[0] - a[0])
    .filter(([val]) => val > 0)
    .slice(0, 3)
    .map(([, idx]) => idx);

  // Peak focus hour
  const peakHourIndex = topHourIndices.length > 0 ? topHourIndices[0] : profile?.peak_hour ?? 20;

  const formatHour12 = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;

  const renderMeterRing = (val: number | null, label: string, hint: string) => {
    const circumference = 213.63; // 2 * PI * 34
    const offset = val !== null ? circumference * (1 - Math.min(1, Math.max(0, val))) : circumference;

    return (
      <div key={label} className="rg">
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            stroke="var(--s2)"
            strokeWidth="6"
            strokeDasharray={val === null ? '2 7' : undefined}
            strokeLinecap={val === null ? 'round' : undefined}
          />
          {val !== null && (
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="var(--ac)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              transform="rotate(-90 40 40)"
            />
          )}
          <text
            x="40"
            y="46"
            textAnchor="middle"
            fill="var(--ink)"
            fontSize="20"
            fontWeight="600"
          >
            {val === null ? '–' : Math.round(val * 100)}
          </text>
        </svg>
        <div className="nm">{label}</div>
        <div className="mute sm">{val === null ? hint : '\u00A0'}</div>
      </div>
    );
  };

  const handleAdjustSlowest = async (topicId: string) => {
    await adaptEstimates(topicId);
  };

  return (
    <div>
      <h1 className="title">Progress</h1>
      <p className="sub">
        {activeMeasuresCount > 0
          ? `Readiness ${score} out of 100, from ${activeMeasuresCount} of 3 measures.`
          : 'Study a little and your score appears here.'}
      </p>

      {/* Readiness Rings */}
      <div className="grp rings" style={{ marginTop: '22px' }}>
        {measures.map((m) => renderMeterRing(m.value, m.name, m.hint))}
      </div>

      {/* Syllabus Mosaic */}
      <h2 className="h2">Syllabus Mosaic</h2>
      <div className="grp pad">
        <div className="mos">
          {mosaic.map((t) => {
            const isHighMastery = (t.mastery || 0) >= 4;
            const isStudied = t.logged_minutes > 0;
            const tileClass = isHighMastery ? 'm' : isStudied ? 's' : '';
            const tip = `${t.name}: ${t.logged_minutes} of ${t.est_minutes} min studied${
              t.mastery ? `, mastery ${t.mastery} of 5` : ''
            }`;

            return (
              <button
                key={t.id}
                className={tileClass}
                onMouseEnter={() => setHoveredTip(tip)}
                onClick={() => setHoveredTip(tip)}
                aria-label={t.name}
              />
            );
          })}
        </div>
        <p className="mute sm" style={{ marginTop: '14px' }}>
          {hoveredTip}
        </p>
      </div>

      {/* Slowest Topic */}
      {slowest_topic && (
        <>
          <h2 className="h2">Slowest Topic</h2>
          <div className="grp">
            <div className="row">
              <div style={{ flex: 1 }}>
                <div className="nm">{slowest_topic.name}</div>
                <div className="mute sm">
                  {slowest_topic.logged_minutes} min studied, {slowest_topic.est_minutes} estimated
                </div>
              </div>
              <button
                className="tx"
                onClick={() => handleAdjustSlowest(slowest_topic.id)}
              >
                Adjust plan
              </button>
            </div>
          </div>
        </>
      )}

      {/* Best Hours Bar Chart */}
      <h2 className="h2">Best Hours</h2>
      <div className="grp pad">
        <div className="peak">
          {hours.map((mins, hr) => {
            const isTop = topHourIndices.includes(hr);
            const heightPercent = Math.max(5, (mins / maxHourValue) * 100);

            return (
              <b
                key={hr}
                className={isTop ? 'h' : ''}
                style={{ height: `${heightPercent}%` }}
                title={`${formatHour12(hr)}: ${mins} min`}
              />
            );
          })}
        </div>
        <div className="axis mute sm">
          <span>12 AM</span>
          <span>12 PM</span>
          <span>11 PM</span>
        </div>
      </div>

      {/* Peak hour placement toggle */}
      <div className="grp" style={{ marginTop: '8px' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span>Put hard topics in my best hour ({formatHour12(peakHourIndex)})</span>
          <button
            className={`sw ${profile?.hard_in_peak ? 'on' : ''}`}
            role="switch"
            aria-checked={profile?.hard_in_peak}
            onClick={() => updateProfile({ hard_in_peak: !profile?.hard_in_peak })}
          />
        </div>
      </div>
    </div>
  );
};
