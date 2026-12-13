"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface SlideTabItem {
  id: string;
  label: string;
  title?: string;
}

interface CursorPosition {
  left: number;
  width: number;
  opacity: number;
}

interface SlideTabsProps {
  tabs?: SlideTabItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
  className?: string;
}

const DEFAULT_TABS: SlideTabItem[] = [
  { id: "home", label: "Home" },
  { id: "pricing", label: "Pricing" },
  { id: "features", label: "Features" },
  { id: "docs", label: "Docs" },
  { id: "blog", label: "Blog" },
];

export const SlideTabs: React.FC<SlideTabsProps> = ({
  tabs = DEFAULT_TABS,
  activeId,
  onSelect,
  className,
}) => {
  const [position, setPosition] = useState<CursorPosition>({
    left: 0,
    width: 0,
    opacity: 0,
  });
  const [internalSelected, setInternalSelected] = useState(0);
  const tabsRef = useRef<Array<HTMLLIElement | null>>([]);

  const resolvedSelected =
    activeId !== undefined
      ? Math.max(
          0,
          tabs.findIndex((t) => t.id === activeId),
        )
      : internalSelected;

  const syncCursorToSelected = useCallback(() => {
    const selectedTab = tabsRef.current[resolvedSelected];
    if (selectedTab) {
      const { width } = selectedTab.getBoundingClientRect();
      setPosition({
        left: selectedTab.offsetLeft,
        width,
        opacity: 1,
      });
    }
  }, [resolvedSelected]);

  useEffect(() => {
    syncCursorToSelected();
    window.addEventListener("resize", syncCursorToSelected);
    return () => window.removeEventListener("resize", syncCursorToSelected);
  }, [syncCursorToSelected, tabs.length]);

  return (
    <ul
      onMouseLeave={syncCursorToSelected}
      className={cn(
        "relative isolate flex w-fit items-center rounded-none border border-black/20 bg-white p-1 dark:border-white/25 dark:bg-[#0c0c0c]",
        className,
      )}
    >
      {tabs.map((tab, i) => (
        <Tab
          key={tab.id}
          ref={(el) => {
            tabsRef.current[i] = el;
          }}
          title={tab.title ?? tab.label}
          isActive={resolvedSelected === i}
          setPosition={setPosition}
          onClick={() => {
            setInternalSelected(i);
            onSelect?.(tab.id);
          }}
        >
          {tab.label}
        </Tab>
      ))}

      <Cursor position={position} />
    </ul>
  );
};

interface TabProps {
  children: React.ReactNode;
  title?: string;
  isActive?: boolean;
  setPosition: React.Dispatch<React.SetStateAction<CursorPosition>>;
  onClick: () => void;
}

const Tab = React.forwardRef<HTMLLIElement, TabProps>(
  ({ children, title, isActive, setPosition, onClick }, ref) => {
    return (
      <li
        ref={ref}
        onMouseEnter={(e) => {
          const el = e.currentTarget;
          const { width } = el.getBoundingClientRect();
          setPosition({
            left: el.offsetLeft,
            width,
            opacity: 1,
          });
        }}
        className="relative z-10 block shrink-0 text-white mix-blend-difference"
      >
        <button
          type="button"
          onClick={onClick}
          title={title}
          aria-current={isActive ? "page" : undefined}
          className="block cursor-pointer px-1.5 py-1.5 font-mono text-[10px] font-medium tracking-tight text-current whitespace-nowrap sm:px-4 sm:py-1.5 sm:text-xs sm:tracking-wide focus-visible:outline-none"
        >
          {children}
        </button>
      </li>
    );
  },
);

Tab.displayName = "Tab";

const Cursor: React.FC<{ position: CursorPosition }> = ({ position }) => {
  return (
    <motion.li
      aria-hidden="true"
      animate={{
        left: position.left,
        width: position.width,
        opacity: position.opacity,
      }}
      transition={{
        type: "spring",
        stiffness: 420,
        damping: 32,
      }}
      className="pointer-events-none absolute inset-y-1 z-0 rounded-none bg-[#0a0a0a] dark:bg-[#ffffff]"
    />
  );
};
