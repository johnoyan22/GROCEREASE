import Navbar from "../../components/public/Navbar";
import HeroSection from "../../components/public/HeroSection";
import CategorySection from "../../components/public/CategorySection";
import LandingFooter from "../../components/public/LandingFooter";
import { AboutGrocerEase, HowItWorks } from "../../components/public/LandingGuide";
import "./LandingPage.css";

function LandingPage() {
    return (
        <div id="home" tabIndex={-1} className="public-site min-h-dvh bg-white">
            <Navbar />
            <main className="px-4 pb-10 sm:px-6 sm:pb-14">
                <HeroSection />
                <HowItWorks />
                <CategorySection />
                <AboutGrocerEase />
            </main>
            <LandingFooter />
        </div>
    );
}

export default LandingPage;
