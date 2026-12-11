import { StyleSheet, View } from 'react-native';
import Svg, { Ellipse, Polygon, Rect } from 'react-native-svg';

type Point = [number, number];

const tile = (x: number, y: number): Point => [(x - y) * 14, (x + y) * 7 - 26];
const shift = ([x, y]: Point, dx: number, dy: number): Point => [x + dx, y + dy];
const points = (vertices: Point[]) => vertices.map(([x, y]) => `${x},${y}`).join(' ');

function overlay(hour: number) {
  if (hour < 6 || hour >= 21) return 'rgba(85,116,160,0.157)';
  if (hour < 10) return 'rgba(246,185,116,0.07)';
  if (hour < 17) return 'transparent';
  return 'rgba(207,119,86,0.125)';
}

export function RoomPreview() {
  const back = tile(0, 0);
  const left = tile(0, 6);
  const right = tile(6, 0);
  const up = (point: Point) => shift(point, 0, -34);
  const floor: { key: string; color: string; vertices: Point[] }[] = [];
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 6; x++) {
      floor.push({
        key: `${x}-${y}`,
        color: (x + y) % 2 === 0 ? '#DAB782' : '#E4C695',
        vertices: [tile(x, y), tile(x + 1, y), tile(x + 1, y + 1), tile(x, y + 1)],
      });
    }
  }
  return (
    <View style={styles.room} accessible accessibilityRole="image" accessibilityLabel="작은 방에 놓인 몽이의 알">
      <Svg width="100%" height="100%" viewBox="-120 -70 240 140" preserveAspectRatio="xMidYMid meet">
        <Polygon points={points([left, back, up(back), up(left)])} fill="#E1CBA6" />
        <Polygon points={points([back, right, up(right), up(back)])} fill="#F7E5C5" />
        {floor.map((item) => (
          <Polygon key={item.key} points={points(item.vertices)} fill={item.color} />
        ))}
        <Polygon
          points={points([left, tile(6, 6), right, shift(right, 0, 5), shift(tile(6, 6), 0, 5), shift(left, 0, 5)])}
          fill="#B38A61"
        />
        <Polygon points={points([tile(2, 2), tile(4, 2), tile(4, 4), tile(2, 4)])} fill="#ABC6A0" />
        <Ellipse cx={0} cy={15.5} rx={16} ry={6.5} fill="#7C9A77" />
        <Polygon points="-11,5 -8,-9 -4,-16 5,-16 11,-8 13,5 9,13 -8,13" fill="#C08264" />
        <Polygon points="-9,4 -6,-8 -3,-14 4,-14 9,-7 11,4 8,11 -7,11" fill="#FFE6B1" />
        <Rect x={-4} y={-3} width={3} height={5} fill="#FFF5DC" />
      </Svg>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: overlay(new Date().getHours()) }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  room: { aspectRatio: 1.65, borderRadius: 24, overflow: 'hidden', backgroundColor: '#E3EADB' },
});
