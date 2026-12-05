import React, { useState } from 'react';
import type { ScreenTimeReport } from '../../lib/types';
import { saveStoredScreenTime } from '../../lib/screentime';

interface ScreenTimeWidgetProps {
  userId: string;
  report: ScreenTimeReport;
  onReportChange: (newReport: ScreenTimeReport) => void;
}

export const ScreenTimeWidget: React.FC<ScreenTimeWidgetProps> = ({
  userId,
  report,
  onReportChange,
}) => {
  const [sliderHours, setSliderHours] = useState(
    Number((report.today_minutes / 60).toFixed(1))
  );

  const handleGrant = () => {
    const updated = saveStoredScreenTime(userId, 'granted', report.today_minutes);
    onReportChange(updated);
  };

  const handleDeny = () => {
    const updated = saveStoredScreenTime(userId, 'denied', report.today_minutes);
    onReportChange(updated);
  };

  const handleSliderChange = (newHours: number) => {
    setSliderHours(newHours);
    const updated = saveStoredScreenTime(userId, report.permission, Math.round(newHours * 60));
    onReportChange(updated);
  };

  if (report.permission === 'prompt') {
    return (
      <div
        className="card"
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          padding: '1.25rem',
          borderRadius: '12px',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ fontWeight: 600, fontSize: '1rem', color: 'var(--fg)' }}>
            Screen Time & Workload Adaptation
          </div>
          <p style={{ margin: '0.4rem 0 0.8rem', fontSize: '0.875rem', color: 'var(--muted)', lineHeight: 1.45 }}>
            Allow Meridian to evaluate your daily device screen time and adjust today's study workload in real time to prevent mental fatigue and eye strain.
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary"
              onClick={handleGrant}
              style={{ padding: '0.45rem 1rem', fontSize: '0.85rem' }}
            >
              Allow Screen Time Access
            </button>
            <button
              className="btn btn-ghost"
              onClick={handleDeny}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.85rem' }}
            >
              Not Now
            </button>
          </div>
        </div>
      </div>
    );
  }

  const fatigueColors = {
    low: { bg: 'rgba(34, 197, 94, 0.12)', text: '#16a34a', border: 'rgba(34, 197, 94, 0.3)' },
    moderate: { bg: 'rgba(59, 130, 246, 0.12)', text: '#2563eb', border: 'rgba(59, 130, 246, 0.3)' },
    high: { bg: 'rgba(245, 158, 11, 0.15)', text: '#d97706', border: 'rgba(245, 158, 11, 0.35)' },
    severe: { bg: 'rgba(239, 68, 68, 0.15)', text: '#dc2626', border: 'rgba(239, 68, 68, 0.35)' },
  };

  const currentTheme = fatigueColors[report.fatigue_level];

  return (
    <div
      className="card"
      style={{
        padding: '1.25rem',
        borderRadius: '12px',
        marginBottom: '1.5rem',
        border: `1px solid ${currentTheme.border}`,
        background: 'var(--card)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--fg)' }}>
            Screen Time & Digital Wellbeing
          </span>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '0.2rem 0.6rem',
              borderRadius: '999px',
              backgroundColor: currentTheme.bg,
              color: currentTheme.text,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {report.fatigue_level} fatigue
          </span>
        </div>

        {report.workload_reduction_pct > 0 ? (
          <div
            style={{
              fontSize: '0.825rem',
              fontWeight: 600,
              color: currentTheme.text,
              background: currentTheme.bg,
              padding: '0.25rem 0.65rem',
              borderRadius: '6px',
            }}
          >
            Workload Adjusted: -{report.workload_reduction_pct}% today
          </div>
        ) : (
          <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
            Normal workload (0% reduction)
          </div>
        )}
      </div>

      <p style={{ fontSize: '0.85rem', color: 'var(--muted)', margin: '0 0 1rem', lineHeight: 1.4 }}>
        {report.recommendation}
      </p>

      {/* Screen Time breakdown bars */}
      <div style={{ background: 'var(--bg)', padding: '0.85rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '0.4rem' }}>
          <span>Logged Device Screen Time</span>
          <span style={{ fontWeight: 600, color: 'var(--fg)' }}>
            {Math.floor(report.today_minutes / 60)}h {report.today_minutes % 60}m
          </span>
        </div>

        {/* Visual Bar */}
        <div style={{ height: '8px', borderRadius: '4px', overflow: 'hidden', display: 'flex', width: '100%', background: 'var(--border)' }}>
          <div
            style={{
              width: `${(report.category_breakdown.work_tools_minutes / Math.max(1, report.today_minutes)) * 100}%`,
              background: '#3b82f6',
            }}
            title={`Work & Tools: ${Math.round(report.category_breakdown.work_tools_minutes / 60)}h`}
          />
          <div
            style={{
              width: `${(report.category_breakdown.social_entertainment_minutes / Math.max(1, report.today_minutes)) * 100}%`,
              background: '#ec4899',
            }}
            title={`Social & Entertainment: ${Math.round(report.category_breakdown.social_entertainment_minutes / 60)}h`}
          />
          <div
            style={{
              width: `${(report.category_breakdown.study_reading_minutes / Math.max(1, report.today_minutes)) * 100}%`,
              background: '#10b981',
            }}
            title={`Study & Reading: ${Math.round(report.category_breakdown.study_reading_minutes / 60)}h`}
          />
        </div>

        <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem', fontSize: '0.75rem', color: 'var(--muted)' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#3b82f6' }} />
            Work: {Math.round(report.category_breakdown.work_tools_minutes / 60)}h
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ec4899' }} />
            Entertainment: {Math.round(report.category_breakdown.social_entertainment_minutes / 60)}h
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }} />
            Study: {Math.round(report.category_breakdown.study_reading_minutes / 60)}h
          </span>
        </div>
      </div>

      {/* Interactive slider for testing/adjusting screen time */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', fontSize: '0.8rem' }}>
        <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>Simulate Screen Time:</span>
        <input
          type="range"
          min="1"
          max="12"
          step="0.5"
          value={sliderHours}
          onChange={(e) => handleSliderChange(parseFloat(e.target.value))}
          style={{ flex: 1 }}
        />
        <span style={{ minWidth: '45px', fontWeight: 600, color: 'var(--fg)', textAlign: 'right' }}>
          {sliderHours} h
        </span>
      </div>
    </div>
  );
};
