import { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { color, font } from '@/lib/theme';

// Four quiet bars and the song. A mood on the profile, not a form field.
export function NowPlaying({ song, tint }: { song: string; tint: string }) {
  const bars = useRef([0, 1, 2, 3].map(() => new Animated.Value(0.35))).current;
  useEffect(() => {
    const loops = bars.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: 520 + i * 130, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.3, duration: 520 + i * 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [bars]);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }} accessibilityLabel={`Now playing ${song}`}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 12, width: 14 }}>
        {bars.map((v, i) => (
          <Animated.View key={i} style={{ width: 2, height: 12, borderRadius: 1, backgroundColor: tint, transform: [{ scaleY: v }] }} />
        ))}
      </View>
      <Text style={{ fontFamily: font.sans, fontSize: 13, color: color.ash }} numberOfLines={1}>{song}</Text>
    </View>
  );
}
