// =============================================
// OnboardIT - Complete App with Supabase Backend
// =============================================

import React, { useState, useEffect, createContext, useContext } from 'react';
import { createClient } from '@supabase/supabase-js';

// =============================================
// SUPABASE CLIENT & CONFIG
// =============================================

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || process.env.REACT_APP_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl || '', supabaseAnonKey || '');

// =============================================
// AUTH CONTEXT & PROVIDER
// =============================================

const AuthContext = createContext({});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [organization, setOrganization] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchProfile(session.user.id);
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchProfile(session.user.id);
      else { setProfile(null); setOrganization(null); setLoading(false); }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function fetchProfile(userId) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*, organization:organizations(*)')
        .eq('id', userId)
        .single();
      if (error) throw error;
      setProfile(data);
      setOrganization(data.organization);
    } catch (err) {
      console.error('Profile fetch error:', err);
    } finally {
      setLoading(false);
    }
  }

  async function signUp(email, password, fullName) {
    return await supabase.auth.signUp({
      email, password,
      options: { data: { full_name: fullName } }
    });
  }

  async function signIn(email, password) {
    return await supabase.auth.signInWithPassword({ email, password });
  }

  async function signOut() {
    return await supabase.auth.signOut();
  }

  async function createOrganization(name) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
    const { data: org, error: orgError } = await supabase
      .from('organizations')
      .insert({ name, slug })
      .select()
      .single();
    if (orgError) return { error: orgError };

    const { error: profileError } = await supabase
      .from('profiles')
      .update({ organization_id: org.id, role: 'owner' })
      .eq('id', user.id);
    if (profileError) return { error: profileError };

    setOrganization(org);
    setProfile(prev => ({ ...prev, organization_id: org.id, role: 'owner' }));
    return { data: org };
  }

  return (
    <AuthContext.Provider value={{
      user, profile, organization, loading,
      signUp, signIn, signOut, createOrganization,
      refreshProfile: () => fetchProfile(user?.id)
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

// =============================================
// DATA HOOKS
// =============================================

export function useTemplates() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);

  async function fetchTemplates() {
    setLoading(true);
    const { data, error } = await supabase
      .from('templates')
      .select('*, items:template_items(*)')
      .order('created_at', { ascending: false });
    if (!error) setTemplates(data || []);
    setLoading(false);
  }

  async function createTemplate(template, orgId) {
    const { data, error } = await supabase
      .from('templates')
      .insert({ name: template.name, description: template.description, organization_id: orgId })
      .select()
      .single();
    if (error) return { error };

    if (template.items?.length > 0) {
      const items = template.items.map((item, idx) => ({
        template_id: data.id,
        task: item.task,
        category: item.category,
        priority: item.priority,
        sort_order: idx
      }));
      await supabase.from('template_items').insert(items);
    }
    await fetchTemplates();
    return { data };
  }

  async function updateTemplate(id, updates) {
    await supabase.from('templates').update({ name: updates.name, description: updates.description }).eq('id', id);
    if (updates.items) {
      await supabase.from('template_items').delete().eq('template_id', id);
      const items = updates.items.map((item, idx) => ({
        template_id: id, task: item.task, category: item.category, priority: item.priority, sort_order: idx
      }));
      await supabase.from('template_items').insert(items);
    }
    await fetchTemplates();
  }

  async function deleteTemplate(id) {
    await supabase.from('templates').delete().eq('id', id);
    await fetchTemplates();
  }

  useEffect(() => { fetchTemplates(); }, []);

  return { templates, loading, createTemplate, updateTemplate, deleteTemplate, refresh: fetchTemplates };
}

export function useOnboardings() {
  const [onboardings, setOnboardings] = useState([]);
  const [loading, setLoading] = useState(true);

  async function fetchOnboardings() {
    setLoading(true);
    const { data, error } = await supabase
      .from('onboardings')
      .select(`
        *,
        items:onboarding_items(*),
        assigned_user:profiles!onboardings_assigned_to_fkey(id, full_name),
        template:templates(id, name)
      `)
      .order('start_date', { ascending: true });
    if (!error) setOnboardings(data || []);
    setLoading(false);
  }

  async function createOnboarding(onboarding, templateId, orgId) {
    const { data: templateItems } = await supabase
      .from('template_items')
      .select('*')
      .eq('template_id', templateId)
      .order('sort_order');

    const { data, error } = await supabase
      .from('onboardings')
      .insert({
        organization_id: orgId,
        template_id: templateId,
        employee_name: onboarding.employee_name,
        department: onboarding.department,
        position: onboarding.position,
        start_date: onboarding.start_date,
        assigned_to: onboarding.assigned_to
      })
      .select()
      .single();

    if (error) return { error };

    if (templateItems?.length > 0) {
      const items = templateItems.map(item => ({
        onboarding_id: data.id,
        task: item.task,
        category: item.category,
        priority: item.priority,
        sort_order: item.sort_order
      }));
      await supabase.from('onboarding_items').insert(items);
    }

    await fetchOnboardings();
    return { data };
  }

  async function toggleItem(itemId, completed, userId) {
    await supabase
      .from('onboarding_items')
      .update({
        completed,
        completed_at: completed ? new Date().toISOString() : null,
        completed_by: completed ? userId : null
      })
      .eq('id', itemId);
    await fetchOnboardings();
  }

  async function deleteOnboarding(id) {
    await supabase.from('onboardings').delete().eq('id', id);
    await fetchOnboardings();
  }

  useEffect(() => {
    fetchOnboardings();
    const subscription = supabase
      .channel('onboardings-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'onboarding_items' }, fetchOnboardings)
      .subscribe();
    return () => subscription.unsubscribe();
  }, []);

  return { onboardings, loading, createOnboarding, toggleItem, deleteOnboarding, refresh: fetchOnboardings };
}

export function useTeamMembers() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  async function fetchMembers() {
    setLoading(true);
    const { data } = await supabase.from('profiles').select('*').order('full_name');
    setMembers(data || []);
    setLoading(false);
  }

  useEffect(() => { fetchMembers(); }, []);

  return { members, loading, refresh: fetchMembers };
}

// =============================================
// HELPER FUNCTIONS
// =============================================

const formatDate = (date) => new Date(date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const getDaysUntil = (date) => Math.ceil((new Date(date) - new Date()) / (1000 * 60 * 60 * 24));

function getErrorMessage(msg) {
  const errors = {
    'Invalid login credentials': 'E-Mail oder Passwort falsch',
    'Email not confirmed': 'E-Mail noch nicht bestätigt',
    'User already registered': 'E-Mail bereits registriert',
  };
  return errors[msg] || msg;
}

// =============================================
// CSS STYLES
// =============================================

const css = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  
  .app {
    min-height: 100vh;
    background: #09090b;
    color: #fafafa;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    overflow-x: hidden;
  }
  
  .mobile-header {
    position: fixed;
    top: 0; left: 0; right: 0;
    height: 56px;
    background: #18181b;
    border-bottom: 1px solid #27272a;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 12px;
    z-index: 50;
  }
  
  .menu-btn, .add-btn {
    width: 44px; height: 44px;
    background: none;
    border: none;
    color: #fafafa;
    font-size: 20px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    -webkit-tap-highlight-color: transparent;
  }
  
  .add-btn {
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    font-size: 24px;
  }
  
  .logo-small {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    font-size: 16px;
  }
  
  .logo-icon {
    width: 28px; height: 28px;
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
  }
  
  .sidebar-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.7);
    z-index: 100;
    opacity: 0;
    visibility: hidden;
    transition: opacity 0.3s, visibility 0.3s;
  }
  
  .sidebar-overlay.open { opacity: 1; visibility: visible; }
  
  .sidebar {
    position: fixed;
    top: 0; left: 0;
    width: 280px;
    height: 100%;
    background: #18181b;
    border-right: 1px solid #27272a;
    z-index: 200;
    transform: translateX(-100%);
    transition: transform 0.3s ease;
    display: flex;
    flex-direction: column;
    padding: 20px 16px;
  }
  
  .sidebar.open { transform: translateX(0); }
  
  .sidebar-close {
    position: absolute;
    top: 12px; right: 12px;
    width: 36px; height: 36px;
    background: none;
    border: none;
    color: #71717a;
    font-size: 24px;
    cursor: pointer;
  }
  
  .sidebar-logo {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 32px;
    padding-top: 8px;
  }
  
  .sidebar-logo .logo-icon { width: 36px; height: 36px; font-size: 18px; }
  .sidebar-logo span { font-size: 20px; font-weight: 600; }
  
  .nav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 14px 16px;
    background: none;
    border: none;
    color: #a1a1aa;
    font-size: 15px;
    font-weight: 500;
    text-align: left;
    border-radius: 8px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    margin-bottom: 4px;
  }
  
  .nav-item.active { background: #27272a; color: #fff; }
  
  .nav-label {
    font-size: 11px;
    font-weight: 600;
    color: #52525b;
    letter-spacing: 0.5px;
    padding: 16px 16px 8px;
    text-transform: uppercase;
  }
  
  .quick-stats { display: flex; gap: 12px; padding: 0 8px; }
  
  .quick-stat {
    flex: 1;
    background: #0a0a0b;
    border-radius: 8px;
    padding: 12px;
    text-align: center;
  }
  
  .quick-stat-value { font-size: 24px; font-weight: 600; }
  .quick-stat-label { font-size: 11px; color: #71717a; margin-top: 2px; }
  
  .sidebar-cta {
    margin-top: auto;
    padding: 14px;
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    border: none;
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    width: 100%;
  }
  
  .user-section {
    padding: 16px 8px;
    border-top: 1px solid #27272a;
    margin-top: 16px;
  }
  
  .user-info {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 12px;
  }
  
  .user-avatar {
    width: 36px; height: 36px;
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
    font-size: 14px;
  }
  
  .user-name { font-size: 14px; font-weight: 500; }
  .user-org { font-size: 12px; color: #71717a; }
  
  .logout-btn {
    width: 100%;
    padding: 10px;
    background: #27272a;
    border: none;
    border-radius: 8px;
    color: #a1a1aa;
    font-size: 13px;
    cursor: pointer;
  }
  
  .main { padding: 72px 16px 24px; min-height: 100vh; }
  
  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 20px;
  }
  
  .page-title { font-size: 24px; font-weight: 600; margin-bottom: 4px; }
  .page-subtitle { font-size: 14px; color: #71717a; }
  
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
    margin-bottom: 24px;
  }
  
  .stat-card {
    background: #18181b;
    border-radius: 12px;
    padding: 16px;
    border-left: 4px solid #6366f1;
  }
  
  .stat-card.orange { border-left-color: #f59e0b; }
  .stat-card.purple { border-left-color: #8b5cf6; }
  .stat-card.green { border-left-color: #22c55e; }
  
  .stat-value { font-size: 28px; font-weight: 600; }
  .stat-label { font-size: 12px; color: #71717a; margin-top: 2px; }
  
  .section-title { font-size: 16px; font-weight: 600; margin-bottom: 12px; }
  
  .card {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 12px;
    padding: 16px;
    margin-bottom: 12px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 12px;
  }
  
  .card-name { font-size: 16px; font-weight: 600; }
  .card-meta { font-size: 13px; color: #71717a; margin-top: 2px; }
  
  .badge {
    padding: 4px 10px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    flex-shrink: 0;
  }
  
  .badge.urgent { background: #fef2f2; color: #dc2626; }
  .badge.warning { background: #fef3c7; color: #d97706; }
  .badge.success { background: #f0fdf4; color: #16a34a; }
  
  .progress-row { display: flex; align-items: center; gap: 12px; }
  
  .progress-bar {
    flex: 1;
    height: 6px;
    background: #27272a;
    border-radius: 3px;
    overflow: hidden;
  }
  
  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, #6366f1, #8b5cf6);
    border-radius: 3px;
    transition: width 0.3s;
  }
  
  .progress-text { font-size: 13px; color: #a1a1aa; min-width: 36px; text-align: right; }
  
  .filters {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding-bottom: 4px;
    margin-bottom: 16px;
    -webkit-overflow-scrolling: touch;
  }
  
  .filters::-webkit-scrollbar { display: none; }
  
  .filter-btn {
    padding: 8px 14px;
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 8px;
    color: #a1a1aa;
    font-size: 13px;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  
  .filter-btn.active { background: #27272a; color: #fff; border-color: #3f3f46; }
  
  .empty { text-align: center; padding: 40px 20px; color: #52525b; }
  
  .loading {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
    color: #71717a;
  }
  
  .back-btn {
    background: none;
    border: none;
    color: #a1a1aa;
    font-size: 14px;
    cursor: pointer;
    padding: 8px 0;
    margin-bottom: 12px;
    -webkit-tap-highlight-color: transparent;
  }
  
  .detail-meta { display: flex; gap: 24px; margin-top: 12px; flex-wrap: wrap; }
  .meta-item { display: flex; flex-direction: column; }
  .meta-label { font-size: 11px; color: #71717a; text-transform: uppercase; letter-spacing: 0.5px; }
  .meta-value { font-size: 15px; font-weight: 600; margin-top: 2px; }
  
  .progress-section {
    background: #18181b;
    border-radius: 12px;
    padding: 16px;
    margin: 20px 0;
  }
  
  .progress-header { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; }
  .progress-bar-large { height: 10px; background: #27272a; border-radius: 5px; overflow: hidden; }
  .progress-stats { font-size: 13px; color: #71717a; margin-top: 10px; }
  
  .category-tabs {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding-bottom: 4px;
    margin-bottom: 16px;
    -webkit-overflow-scrolling: touch;
  }
  
  .category-tabs::-webkit-scrollbar { display: none; }
  
  .category-tab {
    padding: 8px 14px;
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 8px;
    color: #a1a1aa;
    font-size: 13px;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  
  .category-tab.active { background: #27272a; color: #fff; border-color: #3f3f46; }
  
  .checklist-item {
    display: flex;
    align-items: center;
    gap: 14px;
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 10px;
    padding: 14px 16px;
    margin-bottom: 8px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    min-height: 64px;
  }
  
  .checklist-item.completed { opacity: 0.5; }
  
  .checkbox {
    width: 24px; height: 24px;
    border: 2px solid #3f3f46;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: 14px;
    color: #fff;
  }
  
  .checkbox.checked { background: #6366f1; border-color: #6366f1; }
  
  .checklist-content { flex: 1; min-width: 0; }
  .checklist-task { font-size: 14px; font-weight: 500; word-wrap: break-word; }
  .checklist-meta { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #71717a; margin-top: 4px; }
  
  .priority-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
  .priority-dot.high { background: #ef4444; }
  .priority-dot.medium { background: #f59e0b; }
  .priority-dot.low { background: #22c55e; }
  
  .template-card {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 12px;
    padding: 20px;
    margin-bottom: 12px;
  }
  
  .template-icon {
    width: 44px; height: 44px;
    background: #27272a;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    margin-bottom: 12px;
  }
  
  .template-name { font-size: 17px; font-weight: 600; margin-bottom: 4px; }
  .template-desc { font-size: 13px; color: #71717a; margin-bottom: 12px; }
  .template-stats { font-size: 12px; color: #a1a1aa; margin-bottom: 14px; }
  
  .template-btn {
    width: 100%;
    padding: 12px;
    background: #27272a;
    border: none;
    border-radius: 8px;
    color: #fff;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
  }
  
  .add-template-card {
    background: transparent;
    border: 2px dashed #27272a;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 140px;
    cursor: pointer;
    color: #71717a;
  }
  
  .add-template-card span { margin-top: 8px; font-size: 14px; }
  
  .modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.8);
    z-index: 300;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  
  .modal {
    background: #18181b;
    width: 100%;
    max-height: 90vh;
    border-radius: 20px 20px 0 0;
    padding: 24px 20px 34px;
    overflow-y: auto;
    animation: slideUp 0.3s ease;
  }
  
  @keyframes slideUp {
    from { transform: translateY(100%); }
    to { transform: translateY(0); }
  }
  
  .modal-handle {
    width: 40px; height: 4px;
    background: #3f3f46;
    border-radius: 2px;
    margin: 0 auto 20px;
  }
  
  .modal-title { font-size: 20px; font-weight: 600; margin-bottom: 20px; }
  .form-group { margin-bottom: 16px; }
  .form-label { display: block; font-size: 13px; color: #a1a1aa; margin-bottom: 6px; }
  
  .form-input, .form-select {
    width: 100%;
    padding: 14px 16px;
    background: #27272a;
    border: 1px solid #3f3f46;
    border-radius: 10px;
    color: #fff;
    font-size: 16px;
    -webkit-appearance: none;
  }
  
  .form-input:focus, .form-select:focus { outline: none; border-color: #6366f1; }
  
  .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  
  .modal-actions { display: flex; flex-direction: column; gap: 10px; margin-top: 24px; }
  
  .btn {
    padding: 16px;
    border-radius: 12px;
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
    border: none;
    width: 100%;
    -webkit-tap-highlight-color: transparent;
  }
  
  .btn-primary { background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #fff; }
  .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn-secondary { background: #27272a; color: #fff; }
  
  .error-msg {
    background: #fef2f2;
    color: #dc2626;
    padding: 12px 16px;
    border-radius: 8px;
    font-size: 14px;
    margin-bottom: 16px;
  }
  
  .auth-container {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #09090b;
    padding: 20px;
  }
  
  .auth-card {
    background: #18181b;
    border-radius: 16px;
    padding: 32px 24px;
    width: 100%;
    max-width: 400px;
    text-align: center;
  }
  
  .auth-logo {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin-bottom: 24px;
  }
  
  .auth-logo .logo-icon { width: 40px; height: 40px; font-size: 20px; }
  .auth-logo span { font-size: 22px; font-weight: 600; }
  
  .auth-title { font-size: 24px; font-weight: 600; margin: 0 0 8px; }
  .auth-subtitle { font-size: 14px; color: #71717a; margin: 0 0 24px; }
  .auth-form { text-align: left; }
  
  .auth-switch {
    margin-top: 24px;
    font-size: 14px;
    color: #71717a;
  }
  
  .auth-switch button {
    background: none;
    border: none;
    color: #6366f1;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  
  @media (min-width: 768px) {
    .mobile-header { display: none; }
    .sidebar { transform: translateX(0); width: 260px; }
    .sidebar-close { display: none; }
    .main { margin-left: 260px; padding: 32px 40px; }
    .page-title { font-size: 32px; }
    .stats-grid { grid-template-columns: repeat(4, 1fr); gap: 16px; }
    .stat-card { padding: 24px; }
    .stat-value { font-size: 36px; }
    .modal { max-width: 480px; border-radius: 16px; margin: auto; animation: fadeIn 0.2s ease; }
    @keyframes fadeIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
    .modal-handle { display: none; }
    .modal-actions { flex-direction: row; justify-content: flex-end; }
    .modal-actions .btn { width: auto; padding: 12px 24px; }
  }
`;

// =============================================
// MAIN APP COMPONENT
// =============================================

export default function App() {
  return (
    <AuthProvider>
      <style>{css}</style>
      <AuthWrapper>
        <OnboardingApp />
      </AuthWrapper>
    </AuthProvider>
  );
}

function AuthWrapper({ children }) {
  const { user, organization, loading } = useAuth();
  const [authView, setAuthView] = useState('login');

  if (loading) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-logo">
            <div className="logo-icon">⚡</div>
          </div>
          <p style={{color: '#71717a'}}>Laden...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return authView === 'register' 
      ? <RegisterForm onSwitch={() => setAuthView('login')} />
      : <LoginForm onSwitch={() => setAuthView('register')} />;
  }

  if (!organization) {
    return <OrganizationSetup />;
  }

  return children;
}

// =============================================
// AUTH FORMS
// =============================================

function LoginForm({ onSwitch }) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { error } = await signIn(email, password);
    if (error) setError(getErrorMessage(error.message));
    setLoading(false);
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="logo-icon">⚡</div>
          <span>OnboardIT</span>
        </div>
        <h1 className="auth-title">Anmelden</h1>
        <p className="auth-subtitle">Willkommen zurück</p>
        <form onSubmit={handleSubmit} className="auth-form">
          {error && <div className="error-msg">{error}</div>}
          <div className="form-group">
            <label className="form-label">E-Mail</label>
            <input type="email" className="form-input" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@firma.de" required />
          </div>
          <div className="form-group">
            <label className="form-label">Passwort</label>
            <input type="password" className="form-input" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Wird angemeldet...' : 'Anmelden'}
          </button>
        </form>
        <p className="auth-switch">
          Noch kein Konto? <button onClick={onSwitch}>Registrieren</button>
        </p>
      </div>
    </div>
  );
}

function RegisterForm({ onSwitch }) {
  const { signUp } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 6) { setError('Passwort muss mindestens 6 Zeichen haben'); return; }
    setLoading(true);
    const { error } = await signUp(email, password, fullName);
    if (error) setError(getErrorMessage(error.message));
    else setSuccess(true);
    setLoading(false);
  }

  if (success) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <div style={{width:60,height:60,background:'#22c55e',borderRadius:'50%',display:'flex',alignItems:'center',justifyContent:'center',fontSize:28,margin:'0 auto 20px'}}>✓</div>
          <h1 className="auth-title">E-Mail bestätigen</h1>
          <p className="auth-subtitle">Wir haben dir eine E-Mail an <strong>{email}</strong> geschickt.</p>
          <button className="btn btn-primary" onClick={onSwitch}>Zurück zum Login</button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="logo-icon">⚡</div>
          <span>OnboardIT</span>
        </div>
        <h1 className="auth-title">Konto erstellen</h1>
        <p className="auth-subtitle">Starte jetzt kostenlos</p>
        <form onSubmit={handleSubmit} className="auth-form">
          {error && <div className="error-msg">{error}</div>}
          <div className="form-group">
            <label className="form-label">Name</label>
            <input type="text" className="form-input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Max Mustermann" required />
          </div>
          <div className="form-group">
            <label className="form-label">E-Mail</label>
            <input type="email" className="form-input" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@firma.de" required />
          </div>
          <div className="form-group">
            <label className="form-label">Passwort</label>
            <input type="password" className="form-input" value={password} onChange={e => setPassword(e.target.value)} placeholder="Mindestens 6 Zeichen" required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Wird erstellt...' : 'Konto erstellen'}
          </button>
        </form>
        <p className="auth-switch">
          Bereits ein Konto? <button onClick={onSwitch}>Anmelden</button>
        </p>
      </div>
    </div>
  );
}

function OrganizationSetup() {
  const { createOrganization, signOut } = useAuth();
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (orgName.trim().length < 2) { setError('Name muss mindestens 2 Zeichen haben'); return; }
    setLoading(true);
    const { error } = await createOrganization(orgName.trim());
    if (error) setError(getErrorMessage(error.message));
    setLoading(false);
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="logo-icon">⚡</div>
          <span>OnboardIT</span>
        </div>
        <h1 className="auth-title">Team erstellen</h1>
        <p className="auth-subtitle">Wie heißt deine Firma oder dein Team?</p>
        <form onSubmit={handleSubmit} className="auth-form">
          {error && <div className="error-msg">{error}</div>}
          <div className="form-group">
            <label className="form-label">Team-/Firmenname</label>
            <input type="text" className="form-input" value={orgName} onChange={e => setOrgName(e.target.value)} placeholder="z.B. Musterfirma GmbH" required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Wird erstellt...' : 'Team erstellen'}
          </button>
        </form>
        <button style={{marginTop:16,background:'none',border:'none',color:'#71717a',fontSize:14,cursor:'pointer'}} onClick={signOut}>
          Abmelden
        </button>
      </div>
    </div>
  );
}

// =============================================
// MAIN ONBOARDING APP
// =============================================

function OnboardingApp() {
  const { profile, organization, signOut } = useAuth();
  const { templates, createTemplate, updateTemplate, loading: templatesLoading } = useTemplates();
  const { onboardings, createOnboarding, toggleItem, loading: onboardingsLoading } = useOnboardings();
  const { members } = useTeamMembers();

  const [view, setView] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedOnboarding, setSelectedOnboarding] = useState(null);
  const [showModal, setShowModal] = useState(null);
  const [editingTemplate, setEditingTemplate] = useState(null);

  // Keep selected onboarding in sync
  useEffect(() => {
    if (selectedOnboarding) {
      const updated = onboardings.find(o => o.id === selectedOnboarding.id);
      if (updated) setSelectedOnboarding(updated);
    }
  }, [onboardings]);

  const stats = {
    total: onboardings.length,
    pending: onboardings.filter(o => o.status === 'pending').length,
    inProgress: onboardings.filter(o => o.status === 'in-progress').length,
    completed: onboardings.filter(o => o.status === 'completed').length,
    urgent: onboardings.filter(o => getDaysUntil(o.start_date) <= 3 && o.status !== 'completed').length
  };

  const closeSidebar = () => setSidebarOpen(false);
  const navigate = (v) => { setView(v); setSelectedOnboarding(null); closeSidebar(); };

  async function handleCreateOnboarding(data) {
    await createOnboarding(data, data.templateId, organization.id);
    setShowModal(null);
  }

  async function handleToggleItem(itemId, completed) {
    await toggleItem(itemId, !completed, profile.id);
  }

  async function handleCreateTemplate(data) {
    await createTemplate(data, organization.id);
    setShowModal(null);
  }

  async function handleUpdateTemplate(data) {
    await updateTemplate(editingTemplate.id, data);
    setShowModal(null);
    setEditingTemplate(null);
  }

  return (
    <div className="app">
      {/* Mobile Header */}
      <header className="mobile-header">
        <button className="menu-btn" onClick={() => setSidebarOpen(true)}>☰</button>
        <div className="logo-small">
          <div className="logo-icon">⚡</div>
          <span>OnboardIT</span>
        </div>
        <button className="add-btn" onClick={() => setShowModal('new')}>+</button>
      </header>

      {/* Sidebar Overlay */}
      <div className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`} onClick={closeSidebar} />

      {/* Sidebar */}
      <nav className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <button className="sidebar-close" onClick={closeSidebar}>×</button>
        <div className="sidebar-logo">
          <div className="logo-icon">⚡</div>
          <span>OnboardIT</span>
        </div>

        <button className={`nav-item ${view === 'dashboard' ? 'active' : ''}`} onClick={() => navigate('dashboard')}>◐ Dashboard</button>
        <button className={`nav-item ${view === 'onboardings' ? 'active' : ''}`} onClick={() => navigate('onboardings')}>☰ Onboardings</button>
        <button className={`nav-item ${view === 'templates' ? 'active' : ''}`} onClick={() => navigate('templates')}>❐ Vorlagen</button>

        <div className="nav-label">Quick Stats</div>
        <div className="quick-stats">
          <div className="quick-stat">
            <div className="quick-stat-value">{stats.inProgress}</div>
            <div className="quick-stat-label">Aktiv</div>
          </div>
          <div className="quick-stat">
            <div className="quick-stat-value" style={{color: stats.urgent > 0 ? '#ef4444' : '#22c55e'}}>{stats.urgent}</div>
            <div className="quick-stat-label">Dringend</div>
          </div>
        </div>

        <button className="sidebar-cta" onClick={() => { setShowModal('new'); closeSidebar(); }}>+ Neues Onboarding</button>

        {/* User Section */}
        <div className="user-section">
          <div className="user-info">
            <div className="user-avatar">{profile?.full_name?.charAt(0).toUpperCase() || '?'}</div>
            <div>
              <div className="user-name">{profile?.full_name}</div>
              <div className="user-org">{organization?.name}</div>
            </div>
          </div>
          <button className="logout-btn" onClick={signOut}>Abmelden</button>
        </div>
      </nav>

      {/* Main Content */}
      <main className="main">
        {view === 'dashboard' && !selectedOnboarding && (
          <DashboardView stats={stats} onboardings={onboardings} loading={onboardingsLoading} onSelect={o => { setSelectedOnboarding(o); setView('detail'); }} />
        )}
        {view === 'onboardings' && !selectedOnboarding && (
          <OnboardingsView onboardings={onboardings} loading={onboardingsLoading} onSelect={o => { setSelectedOnboarding(o); setView('detail'); }} />
        )}
        {view === 'templates' && (
          <TemplatesView templates={templates} loading={templatesLoading} onEdit={t => { setEditingTemplate(t); setShowModal('template'); }} onNew={() => { setEditingTemplate(null); setShowModal('template'); }} />
        )}
        {selectedOnboarding && (
          <DetailView onboarding={selectedOnboarding} onToggle={handleToggleItem} onBack={() => { setSelectedOnboarding(null); setView('onboardings'); }} />
        )}
      </main>

      {/* Modals */}
      {showModal === 'new' && (
        <NewOnboardingModal templates={templates} members={members} onClose={() => setShowModal(null)} onCreate={handleCreateOnboarding} />
      )}
      {showModal === 'template' && (
        <TemplateModal template={editingTemplate} onClose={() => { setShowModal(null); setEditingTemplate(null); }} onSave={editingTemplate ? handleUpdateTemplate : handleCreateTemplate} />
      )}
    </div>
  );
}

// =============================================
// VIEW COMPONENTS
// =============================================

function DashboardView({ stats, onboardings, loading, onSelect }) {
  const upcoming = onboardings.filter(o => o.status !== 'completed').sort((a, b) => new Date(a.start_date) - new Date(b.start_date)).slice(0, 5);

  return (
    <>
      <h1 className="page-title">Dashboard</h1>
      <p className="page-subtitle">Übersicht aller IT-Onboardings</p>

      <div className="stats-grid">
        <div className="stat-card"><div className="stat-value">{stats.total}</div><div className="stat-label">Gesamt</div></div>
        <div className="stat-card orange"><div className="stat-value">{stats.pending}</div><div className="stat-label">Ausstehend</div></div>
        <div className="stat-card purple"><div className="stat-value">{stats.inProgress}</div><div className="stat-label">In Arbeit</div></div>
        <div className="stat-card green"><div className="stat-value">{stats.completed}</div><div className="stat-label">Fertig</div></div>
      </div>

      <h2 className="section-title">Nächste Starts</h2>

      {loading ? (
        <div className="loading">Laden...</div>
      ) : upcoming.length === 0 ? (
        <div className="empty">Keine anstehenden Onboardings</div>
      ) : (
        upcoming.map(o => {
          const days = getDaysUntil(o.start_date);
          const progress = o.items?.length ? Math.round((o.items.filter(i => i.completed).length / o.items.length) * 100) : 0;
          return (
            <div key={o.id} className="card" onClick={() => onSelect(o)}>
              <div className="card-header">
                <div>
                  <div className="card-name">{o.employee_name}</div>
                  <div className="card-meta">{o.position}</div>
                </div>
                <div className={`badge ${days <= 0 ? 'urgent' : days <= 3 ? 'warning' : 'success'}`}>
                  {days <= 0 ? 'Heute' : days === 1 ? 'Morgen' : `${days} Tage`}
                </div>
              </div>
              <div className="progress-row">
                <div className="progress-bar"><div className="progress-fill" style={{width: `${progress}%`}} /></div>
                <span className="progress-text">{progress}%</span>
              </div>
            </div>
          );
        })
      )}
    </>
  );
}

function OnboardingsView({ onboardings, loading, onSelect }) {
  const [filter, setFilter] = useState('all');
  const filtered = filter === 'all' ? onboardings : onboardings.filter(o => o.status === filter);

  return (
    <>
      <h1 className="page-title">Onboardings</h1>
      <p className="page-subtitle">{onboardings.length} Mitarbeiter</p>

      <div className="filters">
        {['all', 'pending', 'in-progress', 'completed'].map(f => (
          <button key={f} className={`filter-btn ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? 'Alle' : f === 'pending' ? 'Offen' : f === 'in-progress' ? 'Aktiv' : 'Fertig'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="loading">Laden...</div>
      ) : filtered.length === 0 ? (
        <div className="empty">Keine Onboardings gefunden</div>
      ) : (
        filtered.map(o => {
          const days = getDaysUntil(o.start_date);
          const progress = o.items?.length ? Math.round((o.items.filter(i => i.completed).length / o.items.length) * 100) : 0;
          return (
            <div key={o.id} className="card" onClick={() => onSelect(o)}>
              <div className="card-header">
                <div>
                  <div className="card-name">{o.employee_name}</div>
                  <div className="card-meta">{o.position} · {o.department}</div>
                </div>
                <div className={`badge ${days <= 0 ? 'urgent' : days <= 3 ? 'warning' : 'success'}`}>
                  {days <= 0 ? 'Heute' : `${days}d`}
                </div>
              </div>
              <div className="progress-row">
                <div className="progress-bar"><div className="progress-fill" style={{width: `${progress}%`}} /></div>
                <span className="progress-text">{progress}%</span>
              </div>
            </div>
          );
        })
      )}
    </>
  );
}

function DetailView({ onboarding, onToggle, onBack }) {
  const [activeCategory, setActiveCategory] = useState('all');
  const items = onboarding.items || [];
  const categories = ['all', ...new Set(items.map(i => i.category))];
  const filteredItems = activeCategory === 'all' ? items : items.filter(i => i.category === activeCategory);
  const progress = items.length ? Math.round((items.filter(i => i.completed).length / items.length) * 100) : 0;
  const days = getDaysUntil(onboarding.start_date);

  return (
    <>
      <button className="back-btn" onClick={onBack}>← Zurück</button>
      <h1 className="page-title">{onboarding.employee_name}</h1>
      <p className="page-subtitle">{onboarding.position} · {onboarding.department}</p>

      <div className="detail-meta">
        <div className="meta-item">
          <span className="meta-label">Start</span>
          <span className="meta-value">{formatDate(onboarding.start_date)}</span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Verbleibend</span>
          <span className="meta-value" style={{color: days <= 0 ? '#ef4444' : days <= 3 ? '#f59e0b' : '#22c55e'}}>
            {days <= 0 ? 'Heute!' : `${days} Tage`}
          </span>
        </div>
        {onboarding.assigned_user && (
          <div className="meta-item">
            <span className="meta-label">Zugewiesen</span>
            <span className="meta-value">{onboarding.assigned_user.full_name}</span>
          </div>
        )}
      </div>

      <div className="progress-section">
        <div className="progress-header">
          <span>Fortschritt</span>
          <span style={{fontWeight: 600}}>{progress}%</span>
        </div>
        <div className="progress-bar-large"><div className="progress-fill" style={{width: `${progress}%`}} /></div>
        <div className="progress-stats">{items.filter(i => i.completed).length} von {items.length} Aufgaben</div>
      </div>

      <div className="category-tabs">
        {categories.map(cat => (
          <button key={cat} className={`category-tab ${activeCategory === cat ? 'active' : ''}`} onClick={() => setActiveCategory(cat)}>
            {cat === 'all' ? 'Alle' : cat}
          </button>
        ))}
      </div>

      {filteredItems.map(item => (
        <div key={item.id} className={`checklist-item ${item.completed ? 'completed' : ''}`} onClick={() => onToggle(item.id, item.completed)}>
          <div className={`checkbox ${item.completed ? 'checked' : ''}`}>{item.completed && '✓'}</div>
          <div className="checklist-content">
            <div className="checklist-task">{item.task}</div>
            <div className="checklist-meta">
              <span className={`priority-dot ${item.priority}`} />
              {item.category}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

function TemplatesView({ templates, loading, onEdit, onNew }) {
  return (
    <>
      <h1 className="page-title">Vorlagen</h1>
      <p className="page-subtitle">Wiederverwendbare Checklisten</p>

      {loading ? (
        <div className="loading">Laden...</div>
      ) : (
        <>
          {templates.map(t => (
            <div key={t.id} className="template-card">
              <div className="template-icon">❐</div>
              <div className="template-name">{t.name}</div>
              <div className="template-desc">{t.description}</div>
              <div className="template-stats">{t.items?.length || 0} Aufgaben</div>
              <button className="template-btn" onClick={() => onEdit(t)}>Bearbeiten</button>
            </div>
          ))}
          <div className="template-card add-template-card" onClick={onNew}>
            <span style={{fontSize: 32, color: '#6366f1'}}>+</span>
            <span>Neue Vorlage</span>
          </div>
        </>
      )}
    </>
  );
}

// =============================================
// MODALS
// =============================================

function NewOnboardingModal({ templates, members, onClose, onCreate }) {
  const [form, setForm] = useState({
    employee_name: '', department: '', position: '', start_date: '', templateId: templates[0]?.id || '', assigned_to: ''
  });
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    await onCreate(form);
    setLoading(false);
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-handle" />
        <h2 className="modal-title">Neues Onboarding</h2>
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Mitarbeitername *</label>
            <input className="form-input" type="text" required placeholder="Max Mustermann" value={form.employee_name} onChange={e => setForm({...form, employee_name: e.target.value})} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Abteilung *</label>
              <input className="form-input" type="text" required placeholder="IT" value={form.department} onChange={e => setForm({...form, department: e.target.value})} />
            </div>
            <div className="form-group">
              <label className="form-label">Position *</label>
              <input className="form-input" type="text" required placeholder="Developer" value={form.position} onChange={e => setForm({...form, position: e.target.value})} />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Startdatum *</label>
              <input className="form-input" type="date" required value={form.start_date} onChange={e => setForm({...form, start_date: e.target.value})} />
            </div>
            <div className="form-group">
              <label className="form-label">Zugewiesen an</label>
              <select className="form-select" value={form.assigned_to} onChange={e => setForm({...form, assigned_to: e.target.value})}>
                <option value="">-- Auswählen --</option>
                {members.map(m => <option key={m.id} value={m.id}>{m.full_name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Vorlage *</label>
            <select className="form-select" value={form.templateId} onChange={e => setForm({...form, templateId: e.target.value})} required>
              {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Abbrechen</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Erstellen...' : 'Erstellen'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function TemplateModal({ template, onClose, onSave }) {
  const [form, setForm] = useState(template || { name: '', description: '', items: [] });
  const [newTask, setNewTask] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newPriority, setNewPriority] = useState('medium');
  const [loading, setLoading] = useState(false);

  const addItem = () => {
    if (!newTask || !newCategory) return;
    setForm({ ...form, items: [...form.items, { id: Date.now(), task: newTask, category: newCategory, priority: newPriority }] });
    setNewTask(''); setNewCategory('');
  };

  async function handleSave() {
    setLoading(true);
    await onSave(form);
    setLoading(false);
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-handle" />
        <h2 className="modal-title">{template ? 'Vorlage bearbeiten' : 'Neue Vorlage'}</h2>

        <div className="form-group">
          <label className="form-label">Name *</label>
          <input className="form-input" type="text" placeholder="Entwickler Onboarding" value={form.name} onChange={e => setForm({...form, name: e.target.value})} />
        </div>
        <div className="form-group">
          <label className="form-label">Beschreibung</label>
          <input className="form-input" type="text" placeholder="Kurze Beschreibung" value={form.description} onChange={e => setForm({...form, description: e.target.value})} />
        </div>

        <div className="form-group">
          <label className="form-label">Neue Aufgabe</label>
          <input className="form-input" type="text" placeholder="Aufgabe" value={newTask} onChange={e => setNewTask(e.target.value)} style={{marginBottom: 8}} />
          <div className="form-row">
            <input className="form-input" type="text" placeholder="Kategorie" value={newCategory} onChange={e => setNewCategory(e.target.value)} />
            <select className="form-select" value={newPriority} onChange={e => setNewPriority(e.target.value)}>
              <option value="high">Hoch</option>
              <option value="medium">Mittel</option>
              <option value="low">Niedrig</option>
            </select>
          </div>
          <button type="button" className="btn btn-secondary" style={{marginTop: 8}} onClick={addItem}>+ Hinzufügen</button>
        </div>

        <div className="form-group">
          <label className="form-label">Aufgaben ({form.items.length})</label>
          {form.items.map(item => (
            <div key={item.id} style={{display:'flex',alignItems:'center',gap:8,padding:'10px 12px',background:'#27272a',borderRadius:8,marginBottom:6}}>
              <span className={`priority-dot ${item.priority}`} />
              <span style={{flex:1,fontSize:14}}>{item.task}</span>
              <span style={{fontSize:12,color:'#71717a'}}>{item.category}</span>
              <button style={{background:'none',border:'none',color:'#71717a',fontSize:18,cursor:'pointer'}} onClick={() => setForm({...form, items: form.items.filter(i => i.id !== item.id)})}>×</button>
            </div>
          ))}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Abbrechen</button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!form.name || form.items.length === 0 || loading}>
            {loading ? 'Speichern...' : 'Speichern'}
          </button>
        </div>
      </div>
    </div>
  );
}
