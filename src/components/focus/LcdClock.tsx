import React from 'react';

const DIGIT_MAP: string[] = [
  '01110100011001110101110011000101110', // 0
  '00100011000010000100001000010001110', // 1
  '01110100010000100010001000100011111', // 2
  '11110000010000101110000010000111110', // 3
  '00010001100101010010111110001000010', // 4
  '11111100001111000001000011000101110', // 5
  '00110010001000011110100011000101110', // 6
  '11111000010001000100010000100001000', // 7
  '01110100011000101110100011000101110', // 8
  '01110100011000101111000010001001100', // 9
];

interface LcdDigitProps {
  digit: number;
}

const LcdDigit: React.FC<LcdDigitProps> = ({ digit }) => {
  const safeDigit = Math.max(0, Math.min(9, digit));
  const pattern = DIGIT_MAP[safeDigit];

  return (
    <svg className="dg" viewBox="0 0 50 70" aria-hidden="true">
      {Array.from({ length: 35 }, (_, j) => {
        const cx = 5 + (j % 5) * 10;
        const cy = 5 + Math.floor(j / 5) * 10;
        const isOn = pattern[j] === '1';
        return (
          <circle
            key={j}
            cx={cx}
            cy={cy}
            r={3.6}
            className={isOn ? 'on' : ''}
          />
        );
      })}
    </svg>
  );
};

interface LcdClockProps {
  seconds: number;
  totalSeconds?: number;
  isRunning: boolean;
}

export const LcdClock: React.FC<LcdClockProps> = ({
  seconds,
  totalSeconds,
  isRunning,
}) => {
  const isHoursMode = seconds >= 3600;
  const primary = isHoursMode ? Math.floor(seconds / 3600) : Math.floor(seconds / 60);
  const secondary = isHoursMode ? Math.floor((seconds % 3600) / 60) : seconds % 60;

  const d0 = Math.floor(Math.min(99, primary) / 10);
  const d1 = primary % 10;
  const d2 = Math.floor(secondary / 10);
  const d3 = secondary % 10;

  const progressFraction = totalSeconds && totalSeconds > 0
    ? Math.min(1, Math.max(0, (totalSeconds - seconds) / totalSeconds))
    : (seconds % 60) / 60;

  const formatted = `${String(primary).padStart(2, '0')}:${String(secondary).padStart(2, '0')}`;

  return (
    <div className={`lcd ${isRunning ? 'flow' : ''}`} role="timer" aria-label={formatted}>
      <div className="digits">
        <LcdDigit digit={d0} />
        <LcdDigit digit={d1} />
        <div className="colon">
          <i />
          <i />
        </div>
        <LcdDigit digit={d2} />
        <LcdDigit digit={d3} />
      </div>

      <div className="track">
        <i
          style={{
            transform: `scaleX(${progressFraction})`,
          }}
        />
      </div>

      <p className="mute sm">
        {isHoursMode ? 'hours and minutes' : 'minutes and seconds'}
      </p>
    </div>
  );
};
