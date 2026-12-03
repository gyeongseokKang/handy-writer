import { useLocaleStore } from "@/shared/i18n/locale-store";

// 시험은 한국어 화면을 기준으로 쓴다 (jsdom의 navigator.languages는 영어라서 그대로 두면 영어로 시작한다).
useLocaleStore.setState({ locale: "ko" });
