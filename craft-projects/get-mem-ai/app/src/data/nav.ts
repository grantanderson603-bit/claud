export interface NavLink { label: string; href: string }

// Pages that exist in this build link to their own path; the rest are placeholders.
export const features: NavLink[] = [
  { label: "Hold-to-Capture", href: "/features/push-to-remember" },
  { label: "Voice Notes", href: "/features/voice" },
  { label: "Calendar", href: "/" },
  { label: "Web Clipper", href: "/" },
  { label: "Chat", href: "/" },
  { label: "Reminders", href: "/" },
];

export const useCases: NavLink[] = [
  { label: "Agent use cases", href: "/product/agent" },
  { label: "Meetings", href: "/" },
  { label: "Research", href: "/" },
  { label: "Content Writing", href: "/" },
  { label: "Project Planning", href: "/" },
];

export const audiences: NavLink[] = [
  { label: "Founders & Solo Owners", href: "/" },
  { label: "Consultants & Coaches", href: "/" },
  { label: "Leaders & Managers", href: "/" },
  { label: "Content Creators", href: "/" },
];

export const footerColumns: { heading: string; links: NavLink[] }[] = [
  {
    heading: "Quick Links",
    links: [
      { label: "Bring your notes to Recall", href: "/" },
      { label: "Home", href: "/" },
      { label: "Download", href: "/" },
      { label: "Blog", href: "/" },
    ],
  },
  {
    heading: "Community",
    links: [
      { label: "X", href: "/" },
      { label: "YouTube", href: "/" },
      { label: "LinkedIn", href: "/" },
    ],
  },
  {
    heading: "Compare",
    links: [
      { label: "Notebooks", href: "/" },
      { label: "Wikis", href: "/" },
      { label: "Doc editors", href: "/" },
      { label: "Phone notes", href: "/" },
      { label: "Whiteboards", href: "/" },
    ],
  },
  {
    heading: "Support",
    links: [
      { label: "Help & Support", href: "/" },
      { label: "Privacy Policy", href: "/" },
      { label: "Terms of Service", href: "/" },
      { label: "Security", href: "/" },
      { label: "Trust Center", href: "/" },
    ],
  },
];
