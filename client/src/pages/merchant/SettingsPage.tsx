import React, { useEffect, useState, useRef } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { MerchantLayout } from "../../components/MerchantLayout";
import toast from "react-hot-toast";
import { StoreBrandingForm } from "../../components/merchant/settings/StoreBrandingForm";
import { StoreShippingForm } from "../../components/merchant/settings/StoreShippingForm";
import { Spinner } from "../../components/common/Spinner";
import {
  StoreHeroStyleSelector,
  type HeroStyleType,
} from "../../components/merchant/settings/StoreHeroStyleSelector";
import { StoreAccentColorSelector } from "../../components/merchant/settings/StoreAccentColorSelector";
import { api } from "../../config/api";

export const SettingsPage: React.FC = () => {
  const { user, store, setStore, loading: authLoading } = useAuth();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [shippingFee, setShippingFee] = useState("0");
  const [freeShippingThreshold, setFreeShippingThreshold] = useState("0");
  const [heroStyle, setHeroStyle] = useState<HeroStyleType>("hero1");
  const [accentColor, setAccentColor] = useState("#059669");
  const [loading, setLoading] = useState(true);
  const [draftStoreId, setDraftStoreId] = useState<string | number | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const uploadGenerationRef = useRef({ logo: 0, banner: 0 });
  const activeUploadsRef = useRef({ logo: 0, banner: 0 });
  const savingRef = useRef(false);

  const accentColorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const accentColorGenerationRef = useRef(0);
  const latestAccentColorRef = useRef(accentColor);
  const storeSettingsSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeAccountIdRef = useRef<string | number | null>(user?.id ?? null);
  activeAccountIdRef.current = user?.id ?? null;

  const queueStoreSettingsWrite = <T,>(
    accountId: string | number | null,
    write: () => Promise<T>,
  ): Promise<T | null> => {
    const writeForAccount = async () => {
      if (accountId === null || activeAccountIdRef.current !== accountId) {
        return null;
      }
      const result = await write();
      return activeAccountIdRef.current === accountId ? result : null;
    };
    const queuedWrite = storeSettingsSaveQueueRef.current.then(
      writeForAccount,
      writeForAccount,
    );
    storeSettingsSaveQueueRef.current = queuedWrite.then(
      () => undefined,
      () => undefined,
    );
    return queuedWrite;
  };

  useEffect(() => {
    return () => {
      if (accentColorTimeoutRef.current) {
        clearTimeout(accentColorTimeoutRef.current);
      }
      accentColorGenerationRef.current++;
      activeAccountIdRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!store) {
      setDraftStoreId(null);
      return;
    }
    if (draftStoreId === store.id) return;

    setName(store.name || "");
    setDescription(store.description || "");
    setCurrency(store.currency || "USD");
    setLogoUrl(store.logo_url || "");
    setBannerUrl(store.banner_url || "");
    setShippingFee(store.shipping_fee?.toString() || "0");
    setFreeShippingThreshold(store.free_shipping_threshold?.toString() || "0");
    setHeroStyle((store.hero_style as HeroStyleType) || "hero1");
    const storeAccentColor = store.accent_color || "#059669";
    latestAccentColorRef.current = storeAccentColor;
    setAccentColor(storeAccentColor);
    setDraftStoreId(store.id);
    setLoading(false);
  }, [store, draftStoreId]);

  useEffect(() => {
    if (!authLoading && !store) setLoading(false);
  }, [authLoading, store]);

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: "logo" | "banner",
  ) => {
    if (savingRef.current) return;
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    const fd = new FormData();
    fd.append("image", file);
    const uploadGeneration = ++uploadGenerationRef.current[field];
    activeUploadsRef.current[field]++;

    if (field === "logo") setUploadingLogo(true);
    else setUploadingBanner(true);

    try {
      const res = await api.post("/api/upload/single", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (
        res.data.success &&
        uploadGeneration === uploadGenerationRef.current[field]
      ) {
        if (field === "logo") setLogoUrl(res.data.url);
        else setBannerUrl(res.data.url);
        toast.success("Image uploaded!");
      }
    } catch {
      if (uploadGeneration === uploadGenerationRef.current[field]) {
        toast.error("Upload failed");
      }
    } finally {
      activeUploadsRef.current[field] = Math.max(
        0,
        activeUploadsRef.current[field] - 1,
      );
      const hasPendingUploads = activeUploadsRef.current[field] > 0;
      if (field === "logo") setUploadingLogo(hasPendingUploads);
      else setUploadingBanner(hasPendingUploads);
    }
  };

  const handleHeroStyleChange = (newStyle: HeroStyleType) => {
    setHeroStyle(newStyle);
    const accountId = user?.id ?? null;
    void queueStoreSettingsWrite(accountId, () =>
      api.put("/api/stores/me", { hero_style: newStyle }),
    )
      .then((res) => {
        if (res?.data.success) {
          setStore(res.data.store);
          toast.success("Hero layout saved!");
        }
      })
      .catch((err: any) => {
        toast.error(
          err.response?.data?.message || "Failed to save hero layout",
        );
      });
  };

  const handleAccentColorChange = (newColor: string) => {
    latestAccentColorRef.current = newColor;
    setAccentColor(newColor);
    const accountId = user?.id ?? null;
    const generation = ++accentColorGenerationRef.current;
    if (accentColorTimeoutRef.current) {
      clearTimeout(accentColorTimeoutRef.current);
    }
    accentColorTimeoutRef.current = setTimeout(() => {
      void queueStoreSettingsWrite(accountId, async () => {
        if (generation !== accentColorGenerationRef.current) return null;
        return api.put("/api/stores/me", { accent_color: newColor });
      })
        .then((res) => {
          if (
            res?.data.success &&
            generation === accentColorGenerationRef.current
          ) {
            setStore(res.data.store);
            toast.success("Accent color saved!");
          }
        })
        .catch((err: any) => {
          if (generation === accentColorGenerationRef.current) {
            toast.error(
              err.response?.data?.message || "Failed to save accent color",
            );
          }
        });
    }, 350);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (
      activeUploadsRef.current.logo > 0 ||
      activeUploadsRef.current.banner > 0
    ) {
      toast.error("Please wait for image uploads to finish before saving");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const accountId = user?.id ?? null;
    try {
      const res = await queueStoreSettingsWrite(accountId, () =>
        api.put("/api/stores/me", {
          name: name.trim(),
          description: description.trim(),
          currency,
          logo_url: logoUrl,
          banner_url: bannerUrl,
          shipping_fee: Number(shippingFee) || 0,
          free_shipping_threshold: Number(freeShippingThreshold) || 0,
          hero_style: heroStyle,
          accent_color: latestAccentColorRef.current,
        }),
      );
      if (res?.data.success) {
        setStore(res.data.store);
        toast.success("Store settings updated successfully!");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update settings");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (authLoading || loading || (store && draftStoreId !== store.id)) {
    return (
      <MerchantLayout>
        <Spinner padded />
      </MerchantLayout>
    );
  }

  if (!store) return <Navigate to="/merchant/store-setup" replace />;

  return (
    <MerchantLayout>
      <div className="space-y-6 max-w-4xl font-sans">
        <h1 className="text-xl sm:text-2xl text-neutral-900 mt-10">
          Store Settings
        </h1>

        <form onSubmit={handleSave} className="space-y-6">
          {/* Hero Style Selection */}
          <div className="p-6 bg-white border border-neutral-200/90 rounded-3xl shadow-xs">
            <StoreHeroStyleSelector
              value={heroStyle}
              onChange={handleHeroStyleChange}
            />
          </div>

          {/* Brand Accent Color Selection */}
          <div className="p-6 bg-white border border-neutral-200/90 rounded-3xl shadow-xs">
            <StoreAccentColorSelector
              value={accentColor}
              onChange={handleAccentColorChange}
            />
          </div>

          {/* Branding Info */}
          <StoreBrandingForm
            name={name}
            onNameChange={setName}
            description={description}
            onDescriptionChange={setDescription}
            logoUrl={logoUrl}
            onLogoUrlChange={setLogoUrl}
            bannerUrl={bannerUrl}
            onBannerUrlChange={setBannerUrl}
            onFileUpload={handleFileUpload}
            uploadingLogo={uploadingLogo}
            uploadingBanner={uploadingBanner}
            uploadsDisabled={saving}
          />

          {/* Shipping Configuration */}
          <StoreShippingForm
            shippingFee={shippingFee}
            onShippingFeeChange={setShippingFee}
            freeShippingThreshold={freeShippingThreshold}
            onFreeShippingThresholdChange={setFreeShippingThreshold}
          />

          <button
            type="submit"
            disabled={saving || uploadingLogo || uploadingBanner}
            className="py-3 px-7 text-white bg-emerald-600 text-xs font-semibold rounded-full transition disabled:opacity-50 cursor-pointer shadow-xs active:scale-[0.98]"
          >
            {saving ? "Saving Changes..." : "Save Store Settings"}
          </button>
        </form>
      </div>
    </MerchantLayout>
  );
};
