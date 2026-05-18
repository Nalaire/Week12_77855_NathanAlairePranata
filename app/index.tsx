import { useState, useEffect } from "react";
import {
  Alert,
  Text,
  View,
  StyleSheet,
  Button,
  Image,
  ActivityIndicator,
  Platform,
} from "react-native";

import { supabase } from "@/utils/supabase";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Camera } from "expo-camera";
import { Region } from "react-native-maps";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function sendPushNotification(
  expoPushToken: string,
  title: string,
  body: string,
) {
  const message = {
    to: expoPushToken,
    sound: "default",
    title: title,
    body: body,
    data: { someData: "goes here" },
  };

  await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Accept-encoding": "gzip, deflate",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(message),
  });
}

function handleRegistrationError(errorMessage: string) {
  alert(errorMessage);
  throw new Error(errorMessage);
}

async function registerForPushNotificationsAsync() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#FF231F7C",
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") {
    handleRegistrationError(
      "Permission not granted to get push token for push notification!",
    );
  }
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId;
  if (!projectId) {
    handleRegistrationError("Project ID not found");
  }
  try {
    const pushTokenString = (
      await Notifications.getExpoPushTokenAsync({
        projectId,
      })
    ).data;
    console.log("Push Token:", pushTokenString);
    return pushTokenString;
  } catch (e: unknown) {
    handleRegistrationError(`${e}`);
  }
}

type Coordinates = {
  latitude: number;
  longitude: number;
};

export default function Index() {
  const [image, setImage] = useState<string | null>(null);
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [expoPushToken, setExpoPushToken] = useState("");

  // Initialize Notifications
  useEffect(() => {
    registerForPushNotificationsAsync()
      .then((token) => setExpoPushToken(token ?? ""))
      .catch((error: any) => setExpoPushToken(`${error}`));
  }, []);

  // OPEN CAMERA
  const openCamera = async () => {
    const permission = await Camera.requestCameraPermissionsAsync();

    if (!permission.granted) {
      alert("Camera permission is required");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });

    if (!result.canceled) {
      setImage(result.assets[0].uri);
      await getLocation();
    }
  };

  // OPEN GALLERY
  const openGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      alert("Media library permission is required");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });

    if (!result.canceled) {
      setImage(result.assets[0].uri);
      await getLocation();
    }
  };

  // GET LOCATION
  const getLocation = async (): Promise<void> => {
    const { status } = await Location.requestForegroundPermissionsAsync();

    if (status !== "granted") {
      alert("Permission denied! Please allow location access.");
      return;
    }

    const loc = await Location.getCurrentPositionAsync({});
    setLocation({
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
    });
  };

  const region: Region | undefined = location
    ? {
        latitude: location.latitude,
        longitude: location.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }
    : undefined;

  // UPLOAD TO SUPABASE
  const addData = async () => {
    if (!image) {
      Alert.alert("Error", "Pilih atau ambil gambar terlebih dahulu!");
      return;
    }

    if (!location) {
      Alert.alert("Error", "Lokasi belum ditemukan. Pastikan GPS aktif.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(image);
      const arrayBuffer = await response.arrayBuffer();

      const fileExt = image.split(".").pop() || "jpg";
      const fileName = `photo_${Date.now()}.${fileExt}`;

      const { data: uploadData, error: uploadError } = await supabase.storage
        .from("photos")
        .upload(fileName, arrayBuffer, {
          contentType: `image/${fileExt}`,
        });

      if (uploadError) throw new Error(`Storage Error: ${uploadError.message}`);

      const { data: publicUrlData } = supabase.storage
        .from("photos")
        .getPublicUrl(fileName);

      const photoUrl = publicUrlData.publicUrl;

      const { error: dbError } = await supabase.from("week11").insert([
        {
          photo_url: photoUrl,
          latitude: location.latitude,
          longitude: location.longitude,
        },
      ]);

      if (dbError) throw new Error(`Database Error: ${dbError.message}`);

      Alert.alert("Success", "Photo and geolocation successfully saved!");

      if (expoPushToken) {
        await sendPushNotification(
          expoPushToken,
          "Upload Berhasil!",
          `Data berhasil masuk ke database.\nLat: ${location.latitude}, Lng: ${location.longitude}`,
        );
      }

      setImage(null);
      setLocation(null);
    } catch (error: any) {
      Alert.alert("Error", error?.message ?? "Failed to add data.");

      if (expoPushToken) {
        await sendPushNotification(
          expoPushToken,
          "Upload Gagal!",
          `Gagal menyimpan data.\nLat: ${location?.latitude ?? "N/A"}, Lng: ${location?.longitude ?? "N/A"}`,
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.text}>Nathan Alaire Pranata - 00000077855</Text>

      <View style={styles.button}>
        <Button title="OPEN CAMERA" onPress={openCamera} disabled={isLoading} />
      </View>
      <View style={styles.button}>
        <Button
          title="OPEN GALLERY"
          onPress={openGallery}
          disabled={isLoading}
        />
      </View>

      {location && (
        <Text style={styles.locationText}>
          Location: {location.latitude}, {location.longitude}
        </Text>
      )}

      {image && (
        <>
          <Image source={{ uri: image }} style={styles.image} />
          <View style={[styles.button, { marginTop: 15 }]}>
            {isLoading ? (
              <ActivityIndicator size="large" color="#2196F3" />
            ) : (
              <Button
                title="SAVE TO SUPABASE"
                color="#2196F3"
                onPress={addData}
              />
            )}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  text: {
    marginBottom: 20,
    fontWeight: "bold",
  },
  locationText: {
    marginTop: 10,
    fontSize: 12,
    color: "gray",
  },
  button: {
    marginVertical: 5,
    width: 200,
  },
  image: {
    width: 250,
    height: 250,
    marginTop: 20,
    borderRadius: 10,
  },
});
