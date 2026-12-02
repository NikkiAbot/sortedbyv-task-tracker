import type {Metadata} from "next";
import {GeistSans} from "geist/font/sans";
import "./globals.css";
export const metadata:Metadata={metadataBase:process.env.NEXT_PUBLIC_APP_URL?new URL(process.env.NEXT_PUBLIC_APP_URL):undefined,title:"SortedbyV | Team Task Tracker",description:"Shared assignments, deadlines, and review for the SortedbyV team."};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
 return <html lang="en" className={GeistSans.variable}><body>{children}</body></html>;
}
