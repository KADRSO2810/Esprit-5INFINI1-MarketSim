import React from 'react';
import Svg, { Polyline } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';

interface SparklineSvgProps {
  data: number[];
  width?: number;
  height?: number;
  positive?: boolean;
}

export const SparklineSvg: React.FC<SparklineSvgProps> = ({
  data,
  width = 64,
  height = 28,
  positive = true,
}) => {
  const { colors: Colors } = useTheme();
  const stroke = positive ? Colors.bull : Colors.bear;
  const safeData = data.length >= 2 ? data : [1, 1];
  const min = Math.min(...safeData);
  const max = Math.max(...safeData);
  const range = max - min || 1;
  const pad = 2;

  const points = safeData
    .map((val, idx) => {
      const x = pad + (idx / (safeData.length - 1)) * (width - pad * 2);
      const y = height - pad - ((val - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <Svg width={width} height={height}>
      <Polyline
        points={points}
        fill="none"
        stroke={stroke}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};
