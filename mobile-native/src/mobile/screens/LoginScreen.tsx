import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing } from "../../theme";
import { AppTextInput, PrimaryButton, SectionCard } from "../components";

export function LoginScreen({
  email,
  password,
  error,
  loading,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onRegister,
  onGoogleSignIn,
}: {
  email: string;
  password: string;
  error: string | null;
  loading: boolean;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: () => void;
  onRegister: () => void;
  onGoogleSignIn: () => void;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [registering, setRegistering] = useState(false);
  return (
    <View style={styles.container}>
      <View style={styles.brand}>
        <Image source={require("../../../assets/gradion-wordmark.png")} style={styles.brandWordmark} resizeMode="contain" accessibilityLabel="Gradion — poslovno-informacijski sustav" />
      </View>

      <SectionCard title={registering ? "Registracija" : "Prijava"}>
        <View style={styles.form}>
          <AppTextInput
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="Email"
            value={email}
            onChangeText={onEmailChange}
          />
          <View style={styles.passwordField}>
            <AppTextInput
              secureTextEntry={!passwordVisible}
              placeholder="Lozinka"
              value={password}
              onChangeText={onPasswordChange}
            />
            <Pressable
              style={styles.passwordToggle}
              onPress={() => setPasswordVisible((visible) => !visible)}
              accessibilityRole="button"
              accessibilityLabel={passwordVisible ? "Sakrij lozinku" : "Prikazi lozinku"}
            >
              <Text style={styles.passwordToggleText}>{passwordVisible ? "Sakrij" : "Prikazi"}</Text>
            </Pressable>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton label={loading ? "Obrada..." : registering ? "Zatrazi pristup" : "Udi"} onPress={registering ? onRegister : onSubmit} disabled={loading} />
          {!registering && process.env.EXPO_PUBLIC_ENABLE_GOOGLE_LOGIN === "true" ? (
            <Pressable style={styles.googleButton} onPress={onGoogleSignIn} disabled={loading}>
              <Text style={styles.googleButtonText}>Nastavi s Googleom</Text>
            </Pressable>
          ) : null}
          {process.env.EXPO_PUBLIC_ENABLE_SIGNUP === "true" ? (          <Pressable style={styles.registerButton} onPress={() => setRegistering((value) => !value)} disabled={loading}>
            <Text style={styles.registerButtonText}>{registering ? "Vec imam racun" : "Registriraj se za Gradion"}</Text>
          </Pressable>) : null}
          {loading ? <ActivityIndicator color={colors.ink} /> : null}
        </View>
      </SectionCard>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    gap: spacing.lg,
  },
  brand: {
    alignItems: "center",
    gap: spacing.sm,
  },
  brandWordmark: {
    width: 280,
    height: 104,
  },
  form: {
    gap: spacing.md,
  },
  error: {
    color: colors.danger,
    backgroundColor: "#FCECEC",
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
    lineHeight: 20,
  },
  passwordField: { position: "relative" },
  passwordToggle: { position: "absolute", right: spacing.sm, top: 0, bottom: 0, justifyContent: "center", paddingHorizontal: spacing.xs },
  passwordToggleText: { fontSize: 13, fontWeight: "700", color: colors.ink },
  googleButton: { minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  googleButtonText: { fontSize: 16, fontWeight: "700", color: colors.textStrong },
  registerButton: { alignItems: "center", paddingVertical: spacing.xs },
  registerButtonText: { fontSize: 14, fontWeight: "700", color: colors.ink },
});
