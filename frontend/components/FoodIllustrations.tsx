"use client";

import { motion, useReducedMotion } from "framer-motion";

export function FoodLoopLogo({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#14532D" />
      <path
        d="M18 34C18 22.954 26.954 14 38 14C44.5 14 48 18 48 22C48 33.046 39.046 42 28 42C22 42 18 39 18 34Z"
        fill="#4ADE80"
      />
      <path
        d="M20 42C24 35 32 28 42 22"
        stroke="#14532D"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="34" cy="27" r="2.2" fill="#14532D" />
      <circle cx="40" cy="25" r="2.2" fill="#14532D" />
      <path
        d="M35.5 30.5C37 32 39 31.5 40 30"
        stroke="#14532D"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M14 46C18 51 25 53 33 52C42 50.8 49 45 51 37"
        stroke="#BBF7D0"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="4 4"
      />
    </svg>
  );
}

export function HappyAvocado({ className = "w-24 h-24" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
      <path
        d="M50 10C35 10 26 28 22 46C18 64 26 88 50 88C74 88 82 64 78 46C74 28 65 10 50 10Z"
        fill="#166534"
      />
      <path
        d="M50 16C38 16 31 32 28 47C25 62 31 82 50 82C69 82 75 62 72 47C69 32 62 16 50 16Z"
        fill="#BEF264"
      />
      <circle cx="50" cy="60" r="15" fill="#92400E" />
      <circle cx="44" cy="57" r="4" fill="#B45309" opacity="0.6" />
      <circle cx="41" cy="37" r="3" fill="#14532D" />
      <circle cx="59" cy="37" r="3" fill="#14532D" />
      <path d="M44 42C47 46 53 46 56 42" stroke="#14532D" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="36" cy="40" r="3" fill="#FCA5A5" opacity="0.7" />
      <circle cx="64" cy="40" r="3" fill="#FCA5A5" opacity="0.7" />
    </svg>
  );
}

export function HappyTomato({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
      <path d="M50 18L44 10L50 14L56 10L50 18Z" fill="#15803D" />
      <path
        d="M36 22C42 18 58 18 64 22L50 28L36 22Z"
        fill="#22C55E"
      />
      <circle cx="50" cy="56" r="32" fill="#EF4444" />
      <ellipse cx="38" cy="42" rx="7" ry="4" transform="rotate(-25 38 42)" fill="#FCA5A5" opacity="0.5" />
      <circle cx="40" cy="54" r="3.2" fill="#450A0A" />
      <circle cx="60" cy="54" r="3.2" fill="#450A0A" />
      <path d="M44 62C48 66 52 66 56 62" stroke="#450A0A" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function HappyMilkCarton({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
      <path d="M30 28L40 14H60L70 28H30Z" fill="#BAE6FD" stroke="#0284C7" strokeWidth="2.5" />
      <rect x="30" y="28" width="40" height="58" rx="6" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2.5" />
      <rect x="30" y="54" width="40" height="20" fill="#E0F2FE" />
      <circle cx="43" cy="44" r="2.8" fill="#0F172A" />
      <circle cx="57" cy="44" r="2.8" fill="#0F172A" />
      <path d="M46 49C48.5 52 51.5 52 54 49" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function FloatingFoodBackdrop() {
  const reduce = useReducedMotion();
  const floatAnim = reduce
    ? {}
    : {
        y: [0, -12, 0],
        rotate: [-2, 2, -2],
        transition: { duration: 5, repeat: Infinity, ease: "easeInOut" },
      };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <motion.div
        animate={floatAnim}
        className="absolute top-16 left-[4%] opacity-90 hidden xl:block"
      >
        <HappyAvocado className="w-16 h-16 drop-shadow-md" />
      </motion.div>
      <motion.div
        animate={
          reduce
            ? {}
            : {
                y: [0, 12, 0],
                rotate: [3, -3, 3],
                transition: { duration: 6, repeat: Infinity, ease: "easeInOut", delay: 0.5 },
              }
        }
        className="absolute top-10 right-[5%] opacity-90 hidden xl:block"
      >
        <HappyTomato className="w-14 h-14 drop-shadow-md" />
      </motion.div>
      <motion.div
        animate={
          reduce
            ? {}
            : {
                y: [0, -10, 0],
                transition: { duration: 5.5, repeat: Infinity, ease: "easeInOut", delay: 1 },
              }
        }
        className="absolute bottom-6 left-[5%] opacity-90 hidden xl:block"
      >
        <HappyMilkCarton className="w-14 h-14 drop-shadow-md" />
      </motion.div>
    </div>
  );
}
