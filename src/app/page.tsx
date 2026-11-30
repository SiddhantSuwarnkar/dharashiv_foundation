"use client";

import React, { useRef, useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/Button";
import { motion, Variants, useScroll, useTransform, useReducedMotion, useInView } from "framer-motion";

// Centralized Image Configuration
const foundationImages = {
  heroLandscape: "/images/dharashiv-night.png",
  rootsLarge: "/images/tuljabhavani-gate.jpg",
  rootsSmall1: "/images/dharashiv-caves.jpg",
  rootsSmall2: "https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&q=80&w=800",
  students: "/images/students-walking.jpg",
  professionals: "/images/professionals.jpg",
  entrepreneurs: "/images/entrepreneurs.jpg",
  businesses: "https://images.unsplash.com/photo-1664575602276-acd073f104c1?auto=format&fit=crop&q=80&w=800",
  community: "/images/community.jpg"
};

// Base Animations
const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } }
};

const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1 }
  }
};

// ---------------------------------------------------------
// SECTION COMPONENTS
// ---------------------------------------------------------

function HeroSection() {
  const prefersReducedMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState(true); // default true to avoid hydration mismatch
  const ref = useRef(null);
  
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"]
  });

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const shouldDisableParallax = prefersReducedMotion || isMobile;
  const imageY = useTransform(scrollYProgress, [0, 1], ["0%", shouldDisableParallax ? "0%" : "15%"]);

  return (
    <section ref={ref} className="relative pt-28 pb-12 lg:pt-36 lg:pb-16 overflow-hidden bg-white">
      <div className="container px-4 md:px-6 lg:px-8 mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          
          <motion.div initial="hidden" animate="visible" variants={staggerContainer} className="lg:col-span-5 xl:col-span-5 max-w-2xl">
            <motion.p variants={fadeInUp} className="text-sm font-bold tracking-widest text-primary uppercase mb-6">
              Dharashiv Foundation
            </motion.p>
            
            {/* Staggered Word Reveal */}
            <motion.h1 
              variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.15 } } }} 
              className="text-5xl md:text-7xl font-bold tracking-tight mb-6 text-foreground leading-[1.1]"
            >
              <motion.div variants={fadeInUp}>Networking.</motion.div>
              <motion.div variants={fadeInUp} className="text-primary">Connection.</motion.div>
              <motion.div variants={fadeInUp}>Support.</motion.div>
            </motion.h1>
            
            <motion.p variants={fadeInUp} className="text-xl md:text-2xl font-medium text-foreground/80 mb-6 max-w-xl">
              One community. One connection to Dharashiv. Endless possibilities.
            </motion.p>
            <motion.p variants={fadeInUp} className="text-lg text-muted-foreground mb-10 max-w-lg leading-relaxed">
              Dharashiv Foundation brings together students, professionals, entrepreneurs, employees, businesses and people from Dharashiv to build meaningful connections, discover opportunities and support one another.
            </motion.p>
            
            <motion.div variants={fadeInUp} className="flex flex-col sm:flex-row items-center gap-4">
              <Button size="lg" className="w-full sm:w-auto bg-primary text-white hover:bg-accent transition-colors text-base px-8 h-14 rounded-full shadow-lg hover:shadow-xl" asChild>
                <Link href="/register">Register</Link>
              </Button>
              <Button size="lg" variant="outline" className="w-full sm:w-auto border-border text-foreground hover:bg-muted transition-colors text-base px-8 h-14 rounded-full" asChild>
                <Link href="/login">Login</Link>
              </Button>
            </motion.div>
            
            <motion.div variants={fadeInUp} className="mt-12 flex items-center space-x-4">
              <div className="h-px bg-border flex-1 max-w-[100px]"></div>
              <p className="text-sm font-medium text-muted-foreground tracking-wide uppercase">Connected by Dharashiv</p>
              <div className="h-px bg-border flex-1 max-w-[100px]"></div>
            </motion.div>
          </motion.div>

          {/* Hero Imagery */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="relative w-full mt-10 lg:mt-0 lg:col-span-7 xl:col-span-7 aspect-video"
          >
            <motion.div 
              initial={{ scale: 1.03 }}
              animate={{ scale: 1 }}
              transition={{ duration: 1.2, ease: "easeOut" }}
              className="relative w-full h-full rounded-[2rem] overflow-hidden shadow-2xl bg-border"
            >
              <motion.div className="absolute inset-0">
                <Image src={foundationImages.heroLandscape} alt="Dharashiv Community" fill priority className="object-cover object-center" sizes="(max-width: 768px) 100vw, 60vw" />
              </motion.div>
              <div className="absolute inset-0 bg-black/10"></div>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

function RootsSection() {
  const prefersReducedMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState(true);
  const ref = useRef(null);
  
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"]
  });

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const shouldDisableParallax = prefersReducedMotion || isMobile;
  const y1 = useTransform(scrollYProgress, [0, 1], ["0px", shouldDisableParallax ? "0px" : "-30px"]);
  const y2 = useTransform(scrollYProgress, [0, 1], ["0px", shouldDisableParallax ? "0px" : "20px"]);
  const y3 = useTransform(scrollYProgress, [0, 1], ["0px", shouldDisableParallax ? "0px" : "-15px"]);

  return (
    <section id="about" ref={ref} className="py-16 bg-muted overflow-hidden">
      <div className="container px-4 md:px-6 lg:px-8 mx-auto">
        <motion.div 
          initial="hidden" whileInView="visible" viewport={{ once: true, margin: "-100px" }} variants={staggerContainer}
          className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center"
        >
          <div className="max-w-xl">
            <motion.p variants={fadeInUp} className="text-sm font-bold tracking-widest text-primary uppercase mb-4">Our Roots Connect Us</motion.p>
            <motion.h2 variants={fadeInUp} className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight mb-8 text-foreground leading-[1.1]">
              Our roots <br/>connect us.
            </motion.h2>
            <div className="space-y-6 text-lg text-muted-foreground leading-relaxed">
              <motion.p variants={fadeInUp}>
                Whether you live in Dharashiv, Pune, Mumbai, another city or another country, your connection with Dharashiv remains a part of who you are.
              </motion.p>
              <motion.p variants={fadeInUp}>
                Dharashiv Foundation brings that community together — to connect people, share opportunities, support dreams and create a stronger future for Dharashiv.
              </motion.p>
            </div>
          </div>
          
          <div className="grid grid-cols-12 grid-rows-2 gap-4 h-[500px] lg:h-[600px]">
            <motion.div variants={fadeInUp} className="col-span-12 md:col-span-8 row-span-2 relative rounded-3xl overflow-hidden shadow-lg bg-border">
              <motion.div style={{ y: y1 }} className="absolute inset-0 -top-10 -bottom-10">
                <Image src={foundationImages.rootsLarge} alt="Dharashiv Roots" fill className="object-cover" sizes="(max-width: 768px) 100vw, 50vw" />
              </motion.div>
            </motion.div>
            <motion.div variants={fadeInUp} className="hidden md:block col-span-4 row-span-1 relative rounded-3xl overflow-hidden shadow-md bg-border">
              <motion.div style={{ y: y2 }} className="absolute inset-0 -top-6 -bottom-6">
                <Image src={foundationImages.rootsSmall1} alt="Community" fill className="object-cover" sizes="25vw" />
              </motion.div>
            </motion.div>
            <motion.div variants={fadeInUp} className="hidden md:block col-span-4 row-span-1 relative rounded-3xl overflow-hidden shadow-md bg-border">
              <motion.div style={{ y: y3 }} className="absolute inset-0 -top-6 -bottom-6">
                <Image src={foundationImages.rootsSmall2} alt="Agriculture" fill className="object-cover" sizes="25vw" />
              </motion.div>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function ConnectionSection() {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  const pathVariants: Variants = {
    hidden: { pathLength: 0, opacity: 0 },
    visible: { 
      pathLength: 1, 
      opacity: 1,
      transition: { duration: 1.5, ease: "easeOut", delay: 0.2 } 
    }
  };

  const nodeVariants: Variants = {
    hidden: { opacity: 0, y: 10, scale: 0.95 },
    visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.5, ease: "easeOut" } }
  };

  return (
    <section id="how-it-works" className="relative py-16 bg-slate-50 overflow-hidden" ref={ref}>
      {/* Background Image */}
      <div 
        className="absolute inset-0 z-0 opacity-15"
        style={{
          backgroundImage: "url('https://upload.wikimedia.org/wikipedia/commons/b/b1/Raje_Shahaji_Mahadwar_of_Tulja_Bhavani_Temple.jpg')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundAttachment: "fixed"
        }}
      ></div>

      {/* Attractive Background Elements Overlay */}
      <div className="absolute inset-0 bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:16px_16px] opacity-40"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/5 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-primary/5 rounded-full blur-3xl pointer-events-none -translate-y-1/2 translate-x-1/3"></div>
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-primary/5 rounded-full blur-3xl pointer-events-none translate-y-1/3 -translate-x-1/3"></div>
      
      <div className="relative z-10 container px-4 md:px-6 lg:px-8 mx-auto text-center">
        <motion.div initial="hidden" animate={isInView ? "visible" : "hidden"} variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.15 } } }}>
          <motion.p variants={fadeInUp} className="text-sm font-bold tracking-widest text-primary uppercase mb-4">What is Dharashiv Foundation?</motion.p>
          <motion.p variants={fadeInUp} className="text-2xl md:text-3xl lg:text-4xl font-medium text-foreground max-w-4xl mx-auto leading-tight mb-12">
            Dharashiv Foundation is a community platform created to bring together people connected to Dharashiv — regardless of their profession, age, background or current location.
          </motion.p>

          <div className="relative max-w-5xl mx-auto h-[400px] md:h-[500px] flex items-center justify-center">
            
            {/* SVG Connections (Desktop only) */}
            <div className="hidden md:block absolute inset-0 pointer-events-none -z-10">
              <svg className="w-full h-full" viewBox="0 0 1000 500" fill="none" xmlns="http://www.w3.org/2000/svg">
                {!prefersReducedMotion ? (
                  <>
                    <motion.path variants={pathVariants} d="M500 250 L200 120" stroke="#F97316" strokeWidth="2" strokeDasharray="6 6" />
                    <motion.path variants={pathVariants} d="M500 250 L800 120" stroke="#F97316" strokeWidth="2" strokeDasharray="6 6" />
                    <motion.path variants={pathVariants} d="M500 250 L200 380" stroke="#F97316" strokeWidth="2" strokeDasharray="6 6" />
                    <motion.path variants={pathVariants} d="M500 250 L800 380" stroke="#F97316" strokeWidth="2" strokeDasharray="6 6" />
                    <motion.path variants={pathVariants} d="M500 250 L900 250" stroke="#F97316" strokeWidth="2" strokeDasharray="6 6" />
                  </>
                ) : (
                  <>
                    <path d="M500 250 L200 120" stroke="#e5e7eb" strokeWidth="2" />
                    <path d="M500 250 L800 120" stroke="#e5e7eb" strokeWidth="2" />
                    <path d="M500 250 L200 380" stroke="#e5e7eb" strokeWidth="2" />
                    <path d="M500 250 L800 380" stroke="#e5e7eb" strokeWidth="2" />
                    <path d="M500 250 L900 250" stroke="#e5e7eb" strokeWidth="2" />
                  </>
                )}
              </svg>
            </div>

            <motion.div variants={nodeVariants} className="bg-white border-2 border-primary rounded-full w-48 h-48 flex items-center justify-center shadow-xl z-10 relative">
              <div className="text-center">
                <span className="block font-bold text-xl leading-tight text-foreground">Dharashiv<br/><span className="text-primary">Foundation</span></span>
              </div>
            </motion.div>

            <div className="absolute inset-0 grid grid-cols-2 md:grid-cols-5 gap-6 items-center px-4 pointer-events-none">
              <motion.div variants={nodeVariants} className="bg-white pointer-events-auto px-6 py-4 rounded-2xl shadow-sm border border-border md:absolute md:top-20 md:left-32 text-center font-bold text-foreground transition-shadow hover:shadow-md">Students</motion.div>
              <motion.div variants={nodeVariants} className="bg-white pointer-events-auto px-6 py-4 rounded-2xl shadow-sm border border-border md:absolute md:top-20 md:right-32 text-center font-bold text-foreground transition-shadow hover:shadow-md">Professionals</motion.div>
              <motion.div variants={nodeVariants} className="bg-white pointer-events-auto px-6 py-4 rounded-2xl shadow-sm border border-border md:absolute md:bottom-20 md:left-32 text-center font-bold text-foreground transition-shadow hover:shadow-md">Businesses</motion.div>
              <motion.div variants={nodeVariants} className="bg-white pointer-events-auto px-6 py-4 rounded-2xl shadow-sm border border-border md:absolute md:bottom-20 md:right-32 text-center font-bold text-foreground transition-shadow hover:shadow-md">Farmers</motion.div>
              <motion.div variants={nodeVariants} className="bg-white pointer-events-auto px-6 py-4 rounded-2xl shadow-sm border border-border col-span-2 md:col-span-1 md:absolute md:top-1/2 md:-translate-y-1/2 md:right-10 text-center font-bold text-foreground transition-shadow hover:shadow-md">Community</motion.div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------
// MAIN EXPORT
// ---------------------------------------------------------
export default function LandingPage() {
  const prefersReducedMotion = useReducedMotion();
  
  return (
    <div className="flex min-h-screen flex-col font-sans bg-white selection:bg-primary/20 selection:text-primary">
      <Navbar />
      <main className="flex-1">
        
        <HeroSection />
        <RootsSection />
        <ConnectionSection />

        {/* 4. WHY ARE WE BUILDING IT? */}
        <section className="py-16 bg-muted">
          <div className="container px-4 md:px-6 lg:px-8 mx-auto">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true, margin: "-100px" }} variants={staggerContainer} className="flex flex-col lg:flex-row gap-12 lg:gap-16">
              <div className="lg:w-1/3">
                <motion.h2 variants={fadeInUp} className="text-4xl md:text-5xl font-bold tracking-tight mb-6 text-foreground">
                  Why are we building it?
                </motion.h2>
                <motion.p variants={fadeInUp} className="text-xl text-muted-foreground font-medium">
                  Because strong communities create stronger opportunities.
                </motion.p>
              </div>
              
              <div className="lg:w-2/3 grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12">
                {[
                  { num: "01", title: "Connect", desc: "Connect with people who share your roots and interests." },
                  { num: "02", title: "Support", desc: "Support students, businesses, professionals and the community." },
                  { num: "03", title: "Discover", desc: "Discover people, opportunities, events and resources." },
                  { num: "04", title: "Grow Together", desc: "Create relationships that can lead to learning, jobs, businesses and meaningful collaboration." }
                ].map((pillar, idx) => (
                  <motion.div key={idx} variants={fadeInUp} className="group cursor-default">
                    <div className="text-primary font-bold text-lg mb-4 opacity-50 transition-opacity">— {pillar.num}</div>
                    <h3 className="text-2xl font-bold mb-4 text-foreground transition-colors">{pillar.title}</h3>
                    <p className="text-muted-foreground leading-relaxed text-lg">{pillar.desc}</p>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* 5. COMMUNITY SECTION */}
        <section id="community" className="py-16 bg-white">
          <div className="container px-4 md:px-6 lg:px-8 mx-auto">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true, margin: "-100px" }} variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.08 } } }}>
              <motion.h2 variants={fadeInUp} className="text-4xl md:text-5xl font-bold tracking-tight mb-12 text-center max-w-3xl mx-auto text-foreground">
                A community for everyone connected to Dharashiv.
              </motion.h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
                {[
                  { img: foundationImages.students, title: "Students", desc: "Learn, connect and discover opportunities." },
                  { img: foundationImages.professionals, title: "Professionals", desc: "Build relationships and exchange knowledge." },
                  { img: foundationImages.entrepreneurs, title: "Entrepreneurs", desc: "Discover partners, customers and opportunities." },
                  { img: foundationImages.businesses, title: "Businesses", desc: "Find talent, partnerships and support." },
                  { img: foundationImages.community, title: "Community", desc: "Stay connected and contribute to Dharashiv." }
                ].map((item, idx) => (
                  <motion.div key={idx} variants={fadeInUp} className="group relative rounded-3xl overflow-hidden cursor-pointer h-[400px]">
                    <Image src={item.img} alt={item.title} fill sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw" quality={90} className="object-cover transition-transform duration-700 group-hover:scale-105" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-80 transition-opacity"></div>
                    <div className="absolute inset-0 p-6 flex flex-col justify-end">
                      <div className="w-10 h-10 rounded-full bg-primary mb-4 flex items-center justify-center opacity-0 transform translate-y-4 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                        <ArrowRight className="text-white w-5 h-5" />
                      </div>
                      <h3 className="text-2xl font-bold mb-2 text-white">{item.title}</h3>
                      <p className="text-white/80 text-sm font-medium">{item.desc}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* 6. COMMUNITY DIRECTORY AVAILABILITY */}
        <section id="entrepreneurs" className="relative py-16 bg-slate-50 overflow-hidden">
          {/* Village Background Image */}
          <div 
            className="absolute inset-0 z-0 opacity-[0.07]"
            style={{
              backgroundImage: "url('https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&q=80&w=2000')",
              backgroundSize: "cover",
              backgroundPosition: "center",
              backgroundAttachment: "fixed"
            }}
          ></div>
          
          {/* Subtle Gradient Overlay */}
          <div className="absolute top-0 inset-x-0 h-32 bg-gradient-to-b from-white to-transparent z-0"></div>
          <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-white to-transparent z-0"></div>

          <div className="relative z-10 container px-4 md:px-6 lg:px-8 mx-auto">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true, margin: "-100px" }} variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.1 } } }}>
              <div className="flex flex-col md:flex-row items-end justify-between mb-16 gap-6">
                <motion.div variants={fadeInUp} className="max-w-2xl">
                  <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 text-foreground">Meet the people in your community.</h2>
                  <p className="text-xl text-muted-foreground font-medium">Discover entrepreneurs, professionals and businesses connected to Dharashiv.</p>
                </motion.div>
                <motion.div variants={fadeInUp}>
                  <Button size="lg" className="bg-white text-foreground border border-border hover:border-primary hover:text-primary transition-all rounded-full px-8 h-14 shadow-sm" asChild>
                    <Link href="/login">Explore the Community</Link>
                  </Button>
                </motion.div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
                {[
                  { name: "Pradeep Joshi", designation: "Self Employed", companyName: "Joshi Trading Co.", category: "Retail & Trading", location: "Pune, Maharashtra", initials: "PJ" },
                  { name: "Nilesh Landage", designation: "Advocate", companyName: "Landage & Associates Law", category: "Professional Services", location: "Dharashiv, Maharashtra", initials: "NL" },
                  { name: "Arjun Sutar", designation: "Student / Developer", companyName: "Vishwakarma Institute of Technology", category: "Technology & IT", location: "Pune, Maharashtra", initials: "AS" },
                  { name: "Sneha Kulkarni", designation: "Founder & Director", companyName: "Dharashiv Agri Biotech", category: "Agriculture & Allied", location: "Tuljapur, Maharashtra", initials: "SK" },
                ].map((item, idx) => (
                  <motion.div key={idx} variants={fadeInUp} className="bg-white/90 backdrop-blur-sm rounded-3xl overflow-hidden border border-border hover:shadow-xl hover:border-primary/40 transition-all duration-300 group flex flex-col relative z-20">
                    <div className="p-7 flex flex-col h-full">
                      <div className="flex items-center space-x-4 mb-6">
                        <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg border-2 border-primary/20 shadow-inner flex-shrink-0">
                          {item.initials}
                        </div>
                        <div className="overflow-hidden">
                          <h3 className="font-bold text-foreground text-lg group-hover:text-primary transition-colors line-clamp-1">{item.name}</h3>
                          <p className="text-sm text-muted-foreground font-medium line-clamp-1">{item.designation}</p>
                        </div>
                      </div>
                      <div className="mb-6 space-y-1">
                        <p className="font-bold text-foreground line-clamp-2 min-h-[3rem] leading-snug">{item.companyName}</p>
                        <p className="text-sm text-primary font-medium line-clamp-1">{item.category}</p>
                      </div>
                      <div className="mt-auto pt-4 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                        <span>📍 {item.location}</span>
                        <Link href="/login" className="text-primary font-semibold hover:underline">Connect →</Link>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* 7. OPPORTUNITY SECTION */}
        <section className="py-16 bg-white">
          <div className="container px-4 md:px-6 lg:px-8 mx-auto text-center">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true, margin: "-100px" }} variants={staggerContainer}>
              <motion.h2 variants={fadeInUp} className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight mb-12 text-foreground max-w-4xl mx-auto leading-tight">
                One connection can lead to <span className="text-primary">many possibilities.</span>
              </motion.h2>
              
              <motion.div variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.1 } } }} className="flex flex-wrap justify-center gap-x-8 md:gap-x-12 gap-y-8 max-w-5xl mx-auto">
                {['Learning', 'Jobs', 'Mentorship', 'Business', 'Partnerships', 'Referrals', 'Events', 'Community Support'].map((item) => (
                  <motion.div key={item} variants={fadeInUp} className="flex items-center">
                    <span className="text-2xl md:text-3xl font-bold text-muted-foreground">
                      {item}
                    </span>
                  </motion.div>
                ))}
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* 8. MEMBER EVENTS */}
        <section id="events" className="py-32 bg-muted">
          <div className="container px-4 md:px-6 lg:px-8 mx-auto">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true, margin: "-100px" }} variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.1 } } }}>
              <motion.div variants={fadeInUp} className="mb-16">
                <h2 className="text-4xl md:text-5xl font-bold tracking-tight text-foreground">Stay connected.</h2>
              </motion.div>
              
              <div className="rounded-3xl border border-border bg-white p-8 text-center">
                <p className="mb-6 text-lg text-muted-foreground">Upcoming events are shown to active members when they are published.</p>
                <Button asChild>
                  <Link href="/login">Sign in to view events</Link>
                </Button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 8.5 STUDENT IDEA SUBMISSION */}
        <section className="relative py-24 overflow-hidden">
          {/* Background Image with Overlay */}
          <div className="absolute inset-0 z-0">
            <Image 
              src="https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&q=80&w=2000" 
              alt="Dharashiv Village Background" 
              fill 
              quality={90}
              className="object-cover object-center" 
            />
            <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"></div>
          </div>
          
          <div className="container relative z-10 px-4 md:px-6 lg:px-8 mx-auto">
            <motion.div 
              initial="hidden" 
              whileInView="visible" 
              viewport={{ once: true, margin: "-100px" }} 
              variants={staggerContainer}
              className="bg-white/10 backdrop-blur-md border border-white/20 rounded-3xl p-8 md:p-12 lg:p-16 max-w-5xl mx-auto text-center shadow-2xl relative overflow-hidden"
            >
              {/* Decorative elements */}
              <div className="absolute top-0 right-0 w-64 h-64 bg-primary/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>
              <div className="absolute bottom-0 left-0 w-64 h-64 bg-white/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2"></div>

              <motion.div variants={fadeInUp} className="relative z-10">
                <div className="inline-block px-4 py-1.5 rounded-full bg-white/20 text-white text-sm font-bold uppercase tracking-wider mb-6 border border-white/30 backdrop-blur-sm shadow-sm">
                  Student Initiative
                </div>
                <h2 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight mb-6 text-white drop-shadow-md">
                  For Students of Dharashiv
                </h2>
                <p className="text-xl md:text-2xl text-white/95 mb-10 max-w-3xl mx-auto leading-relaxed font-medium drop-shadow-sm">
                  Have a business idea, startup idea, social initiative or innovative project? Share it with the Dharashiv Foundation.
                </p>
                <Button size="lg" className="bg-primary text-white hover:bg-primary/90 text-lg font-bold px-10 h-16 rounded-full shadow-[0_0_30px_rgba(249,115,22,0.3)] transition-transform hover:scale-105 border border-primary/50" asChild>
                  <Link href="/login?redirect=/student/idea-submission">Submit Your Idea</Link>
                </Button>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* 9. FINAL CTA */}
        <section className="py-16 lg:py-24 bg-primary text-white text-center relative overflow-hidden">
          <motion.div 
            animate={prefersReducedMotion ? {} : { opacity: [0.05, 0.1, 0.05] }} 
            transition={{ repeat: Infinity, duration: 8, ease: "easeInOut" }} 
            className="absolute inset-0 pointer-events-none"
          >
            <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <pattern id="network-pattern-final" width="60" height="60" patternUnits="userSpaceOnUse">
                  <path d="M30 0L60 30L30 60L0 30Z" stroke="currentColor" strokeWidth="1" fill="none"/>
                  <circle cx="30" cy="30" r="3" fill="currentColor"/>
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#network-pattern-final)" />
            </svg>
          </motion.div>
          
          <div className="container relative z-10 px-4 md:px-6 lg:px-8 mx-auto max-w-4xl">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={staggerContainer}>
              <motion.h2 variants={fadeInUp} className="text-5xl md:text-7xl font-bold tracking-tight mb-8 leading-[1.1]">
                Your roots.<br/>
                Your people.<br/>
                Your opportunities.
              </motion.h2>
              <motion.p variants={fadeInUp} className="text-xl md:text-2xl text-white/90 mb-16 max-w-2xl mx-auto leading-relaxed font-medium">
                No matter where life takes you, your connection with Dharashiv can bring you closer to people, ideas and opportunities that matter.
              </motion.p>
              <motion.div variants={fadeInUp} className="flex flex-col sm:flex-row items-center justify-center gap-6">
                <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px] bg-white text-primary hover:bg-muted text-lg font-bold px-10 h-16 rounded-full shadow-xl" asChild>
                  <Link href="/register">Register</Link>
                </Button>
                <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px] bg-black text-white hover:bg-gray-900 text-lg font-bold px-10 h-16 rounded-full shadow-2xl" asChild>
                  <Link href="/login">Login</Link>
                </Button>
              </motion.div>
            </motion.div>
          </div>
        </section>

      </main>
      <Footer />
    </div>
  );
}
