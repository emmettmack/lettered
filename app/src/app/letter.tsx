import { closed } from '@/lib/door';
import { router, Redirect } from 'expo-router';
import { useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { Band, Back, Screen, tap } from '@/components/ui';
import { color, font } from '@/lib/theme';

// The acceptance email. It arrives sealed. You break the seal, then it reads.
export default function Letter() {
  if (closed) return <Redirect href="/" />; // the door is shut: only sign-in, the application and Received are reachable
  const [open, setOpen] = useState(false);
  const seal = useRef(new Animated.Value(1)).current;
  const body = useRef(new Animated.Value(0)).current;

  const breakSeal = () => {
    tap();
    Animated.parallel([
      Animated.timing(seal, { toValue: 0, duration: 520, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(body, { toValue: 1, duration: 900, delay: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
    setOpen(true);
  };

  return (
    <Screen pad={false} style={{ backgroundColor: color.paper }}>
      <View style={{ paddingHorizontal: 28 }}>
        <Back tint={color.night} />
      </View>
      <View style={{ flex: 1, paddingHorizontal: 32, paddingTop: 40 }}>
        <Text style={{ fontFamily: font.sansMedium, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase', color: '#6B6556' }}>From lettered</Text>

        {!open && (
          <Animated.View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', opacity: seal, transform: [{ scale: seal.interpolate({ inputRange: [0, 1], outputRange: [1.25, 1] }) }] }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Break the seal" onPress={breakSeal} style={{ width: 112, height: 112, borderRadius: 56, backgroundColor: color.night, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } }}>
              <Text style={{ fontFamily: font.serif, fontSize: 52, color: color.paper, marginTop: -6 }}>l</Text>
            </Pressable>
            <Text style={{ fontFamily: font.serif, fontSize: 20, color: '#3B3830', marginTop: 28 }}>For you.</Text>
            <Text style={{ fontFamily: font.sans, fontSize: 13, color: '#6B6556', marginTop: 6 }}>Tap to open.</Text>
          </Animated.View>
        )}

        {open && (
          <Animated.View style={{ opacity: body, transform: [{ translateY: body.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
            <Text style={{ fontFamily: font.serif, fontSize: 40, lineHeight: 44, color: color.night, marginTop: 40, letterSpacing: -0.5 }}>You’re in.</Text>
            <Text style={{ fontFamily: font.serif, fontSize: 22, lineHeight: 30, color: '#3B3830', marginTop: 16 }}>Your acceptance doesn’t expire.</Text>
            <Band width={56} style={{ marginTop: 36 }} />
            <Pressable accessibilityRole="link" onPress={() => router.replace('/rules')} style={{ marginTop: 40, alignSelf: 'flex-start', borderBottomWidth: 1, borderBottomColor: color.night, paddingBottom: 2 }}>
              <Text style={{ fontFamily: font.sansSemi, fontSize: 16, color: color.night }}>Open lettered</Text>
            </Pressable>
          </Animated.View>
        )}
      </View>
    </Screen>
  );
}
