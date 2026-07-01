import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '../lib/db';
import { requireAuth, getAuth, errorResponse } from '../lib/auth';
import { SiteConfig } from '../models/SiteConfig';
import mongoose from 'mongoose';

let configCache: { data: unknown; timestamp: number } | null = null;
const CACHE_TTL = 5 * 60 * 1000;

export async function GET(req: NextRequest) {
    try {
        const now = Date.now();
        if (configCache && (now - configCache.timestamp) < CACHE_TTL) {
            return NextResponse.json(configCache.data, {
                headers: {
                    'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
                    'X-Cache': 'HIT'
                }
            });
        }

        await connectDB();

        let config = await SiteConfig.findOne().lean();
        if (!config) {
            const defaultConfig = {
                siteName: 'AI Tool Finder',
                siteDescription: 'Discover the best AI tools for your needs',
                logo: '/logo.svg',
                logoLight: '/logo-light.svg',
                logoDark: '/logo-dark.svg',
                favicon: '/favicon.ico',
                primaryColor: '#10b981',
                secondaryColor: '#3b82f6',
                allowUserRegistration: true,
                allowUserSubmissions: true,
                requireApprovalForSubmissions: true,
                requireApprovalForReviews: true,
                footerText: '© 2024 AI Tool Finder. All rights reserved.',
                contactEmail: '',
                socialLinks: {
                    twitter: '',
                    facebook: '',
                    instagram: '',
                    linkedin: '',
                    github: ''
                },
                analyticsId: '',
                customCss: '',
                customJs: '',
                adsenseEnabled: false,
                adsensePublisherId: '',
                adsenseAutoAds: true,
                adsenseAdUnits: [],
                metaTags: {
                    title: 'AI Tool Finder - Discover the Best AI Tools',
                    description: 'Find the best AI tools for your needs, from content creation to productivity and beyond.',
                    keywords: 'AI tools, artificial intelligence, productivity tools, AI software',
                    ogImage: '/og-image.svg'
                },
                defaultTheme: 'system',
                allowThemeToggle: true,
                activeTheme: 'theme-one'
            };
            const created = await SiteConfig.create(defaultConfig);
            config = created.toObject();
        }

        configCache = {
            data: config,
            timestamp: now
        };

        return NextResponse.json(config, {
            headers: {
                'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
                'X-Cache': 'MISS'
            }
        });
    } catch (error: unknown) {
        console.error('Error fetching site config:', error);
        if (configCache) {
            return NextResponse.json(configCache.data, {
                headers: {
                    'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
                    'X-Cache': 'STALE'
                }
            });
        }
        return errorResponse('Failed to fetch site configuration', 500);
    }
}

export async function PUT(req: NextRequest) {
    try {
        await connectDB();
        const auth = await requireAuth();

        const user = await getAuth();
        const isAdmin = (user?.publicMetadata as Record<string, unknown>)?.role === 'admin';
        const userEmail = user?.emailAddresses?.[0]?.emailAddress || '';
        const isAdminDomain = userEmail.endsWith('@webbuddy.agency');

        if (!isAdmin && !isAdminDomain) {
            return NextResponse.json({
                error: 'Not authorized to update site settings',
                details: 'User is not an admin'
            }, { status: 403 });
        }

        let config = await SiteConfig.findOne();
        if (!config) {
            config = await SiteConfig.create({});
        }

        const body = await req.json();
        const updateData = {
            ...body,
            updatedAt: new Date()
        };

        if (body.metaTags) {
            updateData.metaTags = {
                ...(config.metaTags || {}),
                ...body.metaTags
            };
        }

        if (body.socialLinks) {
            updateData.socialLinks = {
                ...(config.socialLinks || {}),
                ...body.socialLinks
            };
        }

        if (body.adsensePublisherId && !body.adsensePublisherId.match(/^ca-pub-[0-9]{10,16}$/)) {
            return NextResponse.json({
                error: 'Invalid AdSense Publisher ID format. Must be in format: ca-pub-XXXXXXXXXX'
            }, { status: 400 });
        }

        await mongoose.model('SiteConfig').updateOne(
            { _id: config._id },
            { $set: updateData },
            { upsert: true }
        );

        // Invalidate cache after update
        configCache = null;

        const updatedConfig = await SiteConfig.findById(config._id).lean();

        configCache = {
            data: updatedConfig,
            timestamp: Date.now()
        };

        return NextResponse.json(updatedConfig);
    } catch (error: unknown) {
        console.error('Error updating site config:', error);
        return errorResponse('Failed to update site configuration', 500);
    }
}

