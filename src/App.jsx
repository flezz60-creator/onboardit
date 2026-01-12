import React, { useState, useEffect, createContext, useContext } from 'react';
import { createClient } from '@supabase/supabase-js';

// Initialize Supabase
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// Auth Context
const AuthContext = createContext();

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [organization, setOrganization] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check active sessions
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        loadOrganization(session.user.id);
      } else {
        setLoading(false);
      }
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        loadOrganization(session.user.id);
      } else {
        setOrganization(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const loadOrganization = async (userId) => {
    try {
      const { data: teamMember, error } = await supabase
        .from('team_members')
        .select('organization_id, role, organizations(*)')
        .eq('user_id', userId)
        .single();

      if (error) throw error;
      
      setOrganization({
        ...teamMember.organizations,
        userRole: teamMember.role
      });
    } catch (error) {
      console.error('Error loading organization:', error);
    } finally {
      setLoading(false);
    }
  };

  const signIn = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const signUp = async (email, password, name) => {
    const { data, error } = await supabase.auth.signUp({ 
      email, 
      password,
      options: {
        data: { name }
      }
    });
    if (error) throw error;
    return data;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const createOrganization = async (orgName, userName) => {
    try {
      // Create organization
      const { data: org, error: orgError } = await supabase
        .from('organizations')
        .insert({ name: orgName })
        .select()
        .single();

      if (orgError) throw orgError;

      // Add user as owner
      const { error: memberError } = await supabase
        .from('team_members')
        .insert({
          organization_id: org.id,
          user_id: user.id,
          email: user.email,
          name: userName,
          role: 'owner'
        });

      if (memberError) throw memberError;

      // Create default templates
      const defaultTemplates = [
        {
          organization_id: org.id,
          name: 'Software Developer',
          description: 'Complete onboarding for new developers',
          category: 'Technical',
          is_default: true,
          items: [
            { id: '1', title: 'Active Directory Account', category: 'accounts', priority: 'high', completed: false },
            { id: '2', title: 'Email Account Setup', category: 'accounts', priority: 'high', completed: false },
            { id: '3', title: 'Laptop & Peripherals', category: 'hardware', priority: 'high', completed: false },
            { id: '4', title: 'VPN Access', category: 'network', priority: 'high', completed: false },
            { id: '5', title: 'Git Repository Access', category: 'software', priority: 'high', completed: false },
            { id: '6', title: 'Development Environment', category: 'software', priority: 'medium', completed: false },
            { id: '7', title: 'Security Training', category: 'security', priority: 'high', completed: false }
          ]
        },
        {
          organization_id: org.id,
          name: 'Standard Employee',
          description: 'Basic onboarding checklist',
          category: 'General',
          is_default: true,
          items: [
            { id: '1', title: 'Email Account', category: 'accounts', priority: 'high', completed: false },
            { id: '2', title: 'Computer Setup', category: 'hardware', priority: 'high', completed: false },
            { id: '3', title: 'Network Access', category: 'network', priority: 'high', completed: false },
            { id: '4', title: 'Security Training', category: 'security', priority: 'high', completed: false }
          ]
        },
        {
          organization_id: org.id,
          name: 'IT Admin',
          description: 'IT Administrator onboarding',
          category: 'Technical',
          is_default: true,
          items: [
            { id: '1', title: 'Admin Account Setup', category: 'accounts', priority: 'high', completed: false },
            { id: '2', title: 'Server Access', category: 'network', priority: 'high', completed: false },
            { id: '3', title: 'Monitoring Tools', category: 'software', priority: 'high', completed: false },
            { id: '4', title: 'Documentation Access', category: 'documentation', priority: 'medium', completed: false }
          ]
        }
      ];

      const { error: templateError } = await supabase
        .from('templates')
        .insert(defaultTemplates);

      if (templateError) throw templateError;

      await loadOrganization(user.id);
    } catch (error) {
      console.error('Error creating organization:', error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{ user, organization, loading, signIn, signUp, signOut, createOrganization }}>
      {children}
    </AuthContext.Provider>
  );
};

const useAuth = () => useContext(AuthContext);

// Auth Component
const Auth = () => {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [needsOrg, setNeedsOrg] = useState(false);
  const { signIn, signUp, createOrganization } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else if (mode === 'register') {
        await signUp(email, password, name);
        setNeedsOrg(true);
      } else if (mode === 'setup-org') {
        await createOrganization(orgName, name);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (needsOrg) {
    return (
      <div style={styles.authContainer}>
        <div style={styles.authBox}>
          <h2 style={styles.authTitle}>🏢 Setup Your Organization</h2>
          <p style={styles.authSubtitle}>Create your company workspace</p>
          
          <form onSubmit={handleSubmit} style={styles.form}>
            <input
              type="text"
              placeholder="Organization Name"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              style={styles.input}
              required
            />
            
            {error && <div style={styles.error}>{error}</div>}
            
            <button type="submit" style={styles.button} disabled={loading}>
              {loading ? 'Creating...' : 'Create Organization'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.authContainer}>
      <div style={styles.authBox}>
        <h2 style={styles.authTitle}>
          {mode === 'login' ? '👋 Welcome Back' : '🚀 Get Started'}
        </h2>
        <p style={styles.authSubtitle}>
          {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
        </p>
        
        <form onSubmit={handleSubmit} style={styles.form}>
          {mode === 'register' && (
            <input
              type="text"
              placeholder="Your Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={styles.input}
              required
            />
          )}
          
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={styles.input}
            required
          />
          
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={styles.input}
            required
          />
          
          {error && <div style={styles.error}>{error}</div>}
          
          <button type="submit" style={styles.button} disabled={loading}>
            {loading ? 'Loading...' : mode === 'login' ? 'Sign In' : 'Sign Up'}
          </button>
          
          <button
            type="button"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            style={styles.switchButton}
          >
            {mode === 'login' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
};

// Custom hooks for data
const useTemplates = () => {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const { organization } = useAuth();

  useEffect(() => {
    if (!organization) return;

    const fetchTemplates = async () => {
      const { data, error } = await supabase
        .from('templates')
        .select('*')
        .eq('organization_id', organization.id)
        .order('created_at', { ascending: false });

      if (!error) setTemplates(data || []);
      setLoading(false);
    };

    fetchTemplates();

    const subscription = supabase
      .channel('templates')
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'templates', filter: `organization_id=eq.${organization.id}` },
        fetchTemplates
      )
      .subscribe();

    return () => subscription.unsubscribe();
  }, [organization]);

  const createTemplate = async (template) => {
    const { data, error } = await supabase
      .from('templates')
      .insert({ ...template, organization_id: organization.id })
      .select()
      .single();
    return { data, error };
  };

  const updateTemplate = async (id, updates) => {
    const { data, error } = await supabase
      .from('templates')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    return { data, error };
  };

  const deleteTemplate = async (id) => {
    const { error } = await supabase
      .from('templates')
      .delete()
      .eq('id', id);
    return { error };
  };

  return { templates, loading, createTemplate, updateTemplate, deleteTemplate };
};

const useOnboardings = () => {
  const [onboardings, setOnboardings] = useState([]);
  const [loading, setLoading] = useState(true);
  const { organization } = useAuth();

  useEffect(() => {
    if (!organization) return;

    const fetchOnboardings = async () => {
      const { data, error } = await supabase
        .from('onboardings')
        .select('*')
        .eq('organization_id', organization.id)
        .order('created_at', { ascending: false });

      if (!error) setOnboardings(data || []);
      setLoading(false);
    };

    fetchOnboardings();

    const subscription = supabase
      .channel('onboardings')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'onboardings', filter: `organization_id=eq.${organization.id}` },
        fetchOnboardings
      )
      .subscribe();

    return () => subscription.unsubscribe();
  }, [organization]);

  const createOnboarding = async (onboarding) => {
    const { data, error } = await supabase
      .from('onboardings')
      .insert({ ...onboarding, organization_id: organization.id })
      .select()
      .single();
    return { data, error };
  };

  const updateOnboarding = async (id, updates) => {
    const { data, error } = await supabase
      .from('onboardings')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    return { data, error };
  };

  const deleteOnboarding = async (id) => {
    const { error } = await supabase
      .from('onboardings')
      .delete()
      .eq('id', id);
    return { error };
  };

  return { onboardings, loading, createOnboarding, updateOnboarding, deleteOnboarding };
};

const useTeamMembers = () => {
  const [members, setMembers] = useState([]);
  const { organization } = useAuth();

  useEffect(() => {
    if (!organization) return;

    const fetchMembers = async () => {
      const { data } = await supabase
        .from('team_members')
        .select('*')
        .eq('organization_id', organization.id);
      
      setMembers(data || []);
    };

    fetchMembers();
  }, [organization]);

  return members;
};

// Detect mobile
const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState(false);
  
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);
  
  return isMobile;
};

// Main App Component
const OnboardIT = () => {
  const { user, organization, loading: authLoading, signOut } = useAuth();
  const { templates, loading: templatesLoading, createTemplate, updateTemplate, deleteTemplate } = useTemplates();
  const { onboardings, loading: onboardingsLoading, createOnboarding, updateOnboarding, deleteOnboarding } = useOnboardings();
  const teamMembers = useTeamMembers();
  
  const [currentView, setCurrentView] = useState('dashboard');
  const [selectedOnboarding, setSelectedOnboarding] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [showNewOnboarding, setShowNewOnboarding] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const isMobile = useIsMobile();

  if (authLoading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner}></div>
        <p>Loading...</p>
      </div>
    );
  }

  if (!user || !organization) {
    return <Auth />;
  }

  const calculateStats = () => {
    const total = onboardings.length;
    const pending = onboardings.filter(o => o.status === 'pending').length;
    const inProgress = onboardings.filter(o => o.status === 'in_progress').length;
    const completed = onboardings.filter(o => o.status === 'completed').length;
    const urgent = onboardings.filter(o => {
      const daysUntil = Math.ceil((new Date(o.start_date) - new Date()) / (1000 * 60 * 60 * 24));
      return daysUntil <= 7 && daysUntil >= 0 && o.status !== 'completed';
    }).length;
    
    return { total, pending, inProgress, completed, urgent };
  };

  const getStatusColor = (status) => {
    const colors = {
      pending: '#f59e0b',
      in_progress: '#3b82f6',
      completed: '#10b981'
    };
    return colors[status] || '#6b7280';
  };

  const getPriorityColor = (priority) => {
    const colors = {
      high: '#ef4444',
      medium: '#f59e0b',
      low: '#10b981'
    };
    return colors[priority] || '#6b7280';
  };

  const getDaysUntilStart = (startDate) => {
    const days = Math.ceil((new Date(startDate) - new Date()) / (1000 * 60 * 60 * 24));
    return days;
  };

  const updateItemCompletion = async (onboardingId, itemId) => {
    const onboarding = onboardings.find(o => o.id === onboardingId);
    const items = onboarding.items.map(item =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    
    const completedCount = items.filter(i => i.completed).length;
    const newStatus = completedCount === items.length ? 'completed' :
                     completedCount > 0 ? 'in_progress' : 'pending';
    
    await updateOnboarding(onboardingId, { items, status: newStatus });
  };

  const DashboardView = () => {
    const stats = calculateStats();
    
    return (
      <div style={styles.dashboardContainer}>
        <div style={styles.statsGrid}>
          <div style={{...styles.statCard, borderLeft: '4px solid #3b82f6'}}>
            <div style={styles.statNumber}>{stats.total}</div>
            <div style={styles.statLabel}>Total</div>
          </div>
          <div style={{...styles.statCard, borderLeft: '4px solid #f59e0b'}}>
            <div style={styles.statNumber}>{stats.pending}</div>
            <div style={styles.statLabel}>Pending</div>
          </div>
          <div style={{...styles.statCard, borderLeft: '4px solid #3b82f6'}}>
            <div style={styles.statNumber}>{stats.inProgress}</div>
            <div style={styles.statLabel}>In Progress</div>
          </div>
          <div style={{...styles.statCard, borderLeft: '4px solid #10b981'}}>
            <div style={styles.statNumber}>{stats.completed}</div>
            <div style={styles.statLabel}>Completed</div>
          </div>
          <div style={{...styles.statCard, borderLeft: '4px solid #ef4444'}}>
            <div style={styles.statNumber}>{stats.urgent}</div>
            <div style={styles.statLabel}>Urgent</div>
          </div>
        </div>

        <div style={styles.recentSection}>
          <h3 style={styles.sectionTitle}>Recent Onboardings</h3>
          {onboardingsLoading ? (
            <p>Loading...</p>
          ) : onboardings.length === 0 ? (
            <div style={styles.emptyState}>
              <div style={styles.emptyStateIcon}>📋</div>
              <p style={styles.emptyStateText}>No onboardings yet</p>
              <button onClick={() => setShowNewOnboarding(true)} style={styles.primaryButton}>
                Create First Onboarding
              </button>
            </div>
          ) : (
            <div style={styles.onboardingsList}>
              {onboardings.slice(0, 5).map(onboarding => (
                <div
                  key={onboarding.id}
                  style={styles.onboardingCard}
                  onClick={() => {
                    setSelectedOnboarding(onboarding);
                    setCurrentView('detail');
                    setSidebarOpen(false);
                  }}
                >
                  <div style={styles.onboardingCardHeader}>
                    <div>
                      <div style={styles.onboardingName}>{onboarding.employee_name}</div>
                      <div style={styles.onboardingPosition}>{onboarding.position}</div>
                    </div>
                    <div style={{...styles.statusBadge, backgroundColor: getStatusColor(onboarding.status)}}>
                      {onboarding.status.replace('_', ' ')}
                    </div>
                  </div>
                  
                  <div style={styles.onboardingMeta}>
                    <span>📅 {new Date(onboarding.start_date).toLocaleDateString('de-DE')}</span>
                    <span style={{
                      color: getDaysUntilStart(onboarding.start_date) <= 7 ? '#ef4444' : '#6b7280'
                    }}>
                      {getDaysUntilStart(onboarding.start_date) > 0
                        ? `${getDaysUntilStart(onboarding.start_date)} days until start`
                        : getDaysUntilStart(onboarding.start_date) === 0
                        ? 'Starts today!'
                        : 'Started'}
                    </span>
                  </div>
                  
                  <div style={styles.progressBar}>
                    <div style={{
                      ...styles.progressFill,
                      width: `${(onboarding.items.filter(i => i.completed).length / onboarding.items.length) * 100}%`
                    }} />
                  </div>
                  <div style={styles.progressText}>
                    {onboarding.items.filter(i => i.completed).length} / {onboarding.items.length} completed
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const OnboardingsListView = () => {
    const [filter, setFilter] = useState('all');
    
    const filteredOnboardings = onboardings.filter(o => 
      filter === 'all' || o.status === filter
    );

    return (
      <div style={styles.listView}>
        <div style={styles.listHeader}>
          <h2>All Onboardings</h2>
          <button onClick={() => setShowNewOnboarding(true)} style={styles.primaryButton}>
            + New Onboarding
          </button>
        </div>

        <div style={styles.filterTabs}>
          {['all', 'pending', 'in_progress', 'completed'].map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              style={{
                ...styles.filterTab,
                ...(filter === f ? styles.filterTabActive : {})
              }}
            >
              {f.replace('_', ' ')}
            </button>
          ))}
        </div>

        {onboardingsLoading ? (
          <p>Loading...</p>
        ) : (
          <div style={styles.onboardingsList}>
            {filteredOnboardings.map(onboarding => (
              <div
                key={onboarding.id}
                style={styles.onboardingCard}
                onClick={() => {
                  setSelectedOnboarding(onboarding);
                  setCurrentView('detail');
                  setSidebarOpen(false);
                }}
              >
                <div style={styles.onboardingCardHeader}>
                  <div>
                    <div style={styles.onboardingName}>{onboarding.employee_name}</div>
                    <div style={styles.onboardingPosition}>{onboarding.position}</div>
                  </div>
                  <div style={{...styles.statusBadge, backgroundColor: getStatusColor(onboarding.status)}}>
                    {onboarding.status.replace('_', ' ')}
                  </div>
                </div>
                
                <div style={styles.onboardingMeta}>
                  <span>📅 {new Date(onboarding.start_date).toLocaleDateString('de-DE')}</span>
                  <span>📧 {onboarding.employee_email}</span>
                </div>
                
                <div style={styles.progressBar}>
                  <div style={{
                    ...styles.progressFill,
                    width: `${(onboarding.items.filter(i => i.completed).length / onboarding.items.length) * 100}%`
                  }} />
                </div>
                <div style={styles.progressText}>
                  {onboarding.items.filter(i => i.completed).length} / {onboarding.items.length} completed
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const DetailView = ({ onboarding }) => {
    const [activeCategory, setActiveCategory] = useState('all');
    
    const categories = ['all', ...new Set(onboarding.items.map(i => i.category))];
    const filteredItems = activeCategory === 'all' 
      ? onboarding.items 
      : onboarding.items.filter(i => i.category === activeCategory);

    return (
      <div style={styles.detailView}>
        <button onClick={() => setCurrentView('onboardings')} style={styles.backButton}>
          ← Back
        </button>

        <div style={styles.detailHeader}>
          <div>
            <h2>{onboarding.employee_name}</h2>
            <p style={styles.detailSubtitle}>{onboarding.position} · {onboarding.employee_email}</p>
          </div>
          <div style={{...styles.statusBadge, backgroundColor: getStatusColor(onboarding.status)}}>
            {onboarding.status.replace('_', ' ')}
          </div>
        </div>

        <div style={styles.detailMeta}>
          <div>📅 Start: {new Date(onboarding.start_date).toLocaleDateString('de-DE')}</div>
          <div style={{
            color: getDaysUntilStart(onboarding.start_date) <= 7 ? '#ef4444' : '#6b7280',
            fontWeight: '500'
          }}>
            {getDaysUntilStart(onboarding.start_date) > 0
              ? `${getDaysUntilStart(onboarding.start_date)} days until start`
              : getDaysUntilStart(onboarding.start_date) === 0
              ? '🎉 Starts today!'
              : '✓ Started'}
          </div>
        </div>

        <div style={styles.progressBar}>
          <div style={{
            ...styles.progressFill,
            width: `${(onboarding.items.filter(i => i.completed).length / onboarding.items.length) * 100}%`
          }} />
        </div>
        <div style={styles.progressText}>
          {onboarding.items.filter(i => i.completed).length} / {onboarding.items.length} completed
        </div>

        <div style={styles.categoryTabs}>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              style={{
                ...styles.categoryTab,
                ...(activeCategory === cat ? styles.categoryTabActive : {})
              }}
            >
              {cat}
            </button>
          ))}
        </div>

        <div style={styles.itemsList}>
          {filteredItems.map(item => (
            <div
              key={item.id}
              style={{
                ...styles.checklistItem,
                ...(item.completed ? styles.checklistItemCompleted : {})
              }}
              onClick={() => updateItemCompletion(onboarding.id, item.id)}
            >
              <div style={styles.checklistItemLeft}>
                <div style={item.completed ? styles.checkboxChecked : styles.checkbox}>
                  {item.completed && '✓'}
                </div>
                <div>
                  <div style={styles.itemTitle}>{item.title}</div>
                  <div style={styles.itemCategory}>{item.category}</div>
                </div>
              </div>
              <div style={{
                ...styles.priorityBadge,
                backgroundColor: getPriorityColor(item.priority)
              }}>
                {item.priority}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={async () => {
            if (confirm('Delete this onboarding?')) {
              await deleteOnboarding(onboarding.id);
              setCurrentView('onboardings');
            }
          }}
          style={styles.deleteButton}
        >
          Delete Onboarding
        </button>
      </div>
    );
  };

  const TemplatesView = () => (
    <div style={styles.listView}>
      <div style={styles.listHeader}>
        <h2>Templates</h2>
        <button onClick={() => {
          setEditingTemplate(null);
          setShowTemplateEditor(true);
        }} style={styles.primaryButton}>
          + New Template
        </button>
      </div>

      {templatesLoading ? (
        <p>Loading...</p>
      ) : (
        <div style={styles.templateGrid}>
          {templates.map(template => (
            <div key={template.id} style={styles.templateCard}>
              <div style={styles.templateCardHeader}>
                <h3>{template.name}</h3>
                <span style={styles.templateCategory}>{template.category}</span>
              </div>
              <p style={styles.templateDescription}>{template.description}</p>
              <div style={styles.templateMeta}>
                <span>{template.items.length} items</span>
                {template.is_default && <span style={styles.defaultBadge}>Default</span>}
              </div>
              <div style={styles.templateActions}>
                <button
                  onClick={() => {
                    setEditingTemplate(template);
                    setShowTemplateEditor(true);
                  }}
                  style={styles.secondaryButton}
                >
                  Edit
                </button>
                <button
                  onClick={async () => {
                    if (confirm('Delete this template?')) {
                      await deleteTemplate(template.id);
                    }
                  }}
                  style={styles.dangerButton}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const TemplateEditor = ({ template, onClose }) => {
    const [name, setName] = useState(template?.name || '');
    const [description, setDescription] = useState(template?.description || '');
    const [category, setCategory] = useState(template?.category || 'General');
    const [items, setItems] = useState(template?.items || []);
    const [newItemTitle, setNewItemTitle] = useState('');
    const [newItemCategory, setNewItemCategory] = useState('accounts');
    const [newItemPriority, setNewItemPriority] = useState('medium');

    const addItem = () => {
      if (!newItemTitle.trim()) return;
      
      setItems([...items, {
        id: Date.now().toString(),
        title: newItemTitle,
        category: newItemCategory,
        priority: newItemPriority,
        completed: false
      }]);
      
      setNewItemTitle('');
    };

    const removeItem = (id) => {
      setItems(items.filter(i => i.id !== id));
    };

    const handleSave = async () => {
      const templateData = { name, description, category, items };
      
      if (template) {
        await updateTemplate(template.id, templateData);
      } else {
        await createTemplate(templateData);
      }
      
      onClose();
    };

    return (
      <div style={styles.modal} onClick={onClose}>
        <div style={styles.modalContent} onClick={e => e.stopPropagation()}>
          <h2>{template ? 'Edit Template' : 'New Template'}</h2>
          
          <div style={styles.formGroup}>
            <label style={styles.label}>Template Name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              style={styles.input}
              placeholder="e.g. Software Developer"
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Description</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              style={{...styles.input, minHeight: '80px'}}
              placeholder="Brief description"
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Category</label>
            <input
              type="text"
              value={category}
              onChange={e => setCategory(e.target.value)}
              style={styles.input}
              placeholder="e.g. Technical, General"
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Checklist Items</label>
            
            <div style={styles.addItemRow}>
              <input
                type="text"
                value={newItemTitle}
                onChange={e => setNewItemTitle(e.target.value)}
                style={{...styles.input, flex: 1}}
                placeholder="Item title"
                onKeyPress={e => e.key === 'Enter' && addItem()}
              />
              
              <select
                value={newItemCategory}
                onChange={e => setNewItemCategory(e.target.value)}
                style={styles.select}
              >
                <option value="accounts">Accounts</option>
                <option value="hardware">Hardware</option>
                <option value="software">Software</option>
                <option value="network">Network</option>
                <option value="security">Security</option>
                <option value="documentation">Documentation</option>
              </select>
              
              <select
                value={newItemPriority}
                onChange={e => setNewItemPriority(e.target.value)}
                style={styles.select}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
              
              <button onClick={addItem} style={styles.addButton}>+</button>
            </div>

            <div style={styles.itemsList}>
              {items.map(item => (
                <div key={item.id} style={styles.templateItem}>
                  <span>{item.title}</span>
                  <div style={styles.templateItemMeta}>
                    <span style={styles.itemBadge}>{item.category}</span>
                    <span style={{
                      ...styles.itemBadge,
                      backgroundColor: getPriorityColor(item.priority)
                    }}>
                      {item.priority}
                    </span>
                    <button
                      onClick={() => removeItem(item.id)}
                      style={styles.removeButton}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={styles.modalActions}>
            <button onClick={onClose} style={styles.secondaryButton}>Cancel</button>
            <button onClick={handleSave} style={styles.primaryButton}>
              {template ? 'Update' : 'Create'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const NewOnboardingModal = ({ onClose }) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [position, setPosition] = useState('');
    const [startDate, setStartDate] = useState('');
    const [templateId, setTemplateId] = useState('');
    const [assignedTo, setAssignedTo] = useState('');

    const handleCreate = async () => {
      const selectedTemplate = templates.find(t => t.id === templateId);
      
      await createOnboarding({
        employee_name: name,
        employee_email: email,
        position,
        start_date: startDate,
        template_id: templateId || null,
        assigned_to: assignedTo || null,
        items: selectedTemplate ? selectedTemplate.items : [],
        status: 'pending'
      });
      
      onClose();
    };

    return (
      <div style={styles.modal} onClick={onClose}>
        <div style={styles.modalContent} onClick={e => e.stopPropagation()}>
          <h2>New Onboarding</h2>
          
          <div style={styles.formGroup}>
            <label style={styles.label}>Employee Name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Position</label>
            <input
              type="text"
              value={position}
              onChange={e => setPosition(e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Template</label>
            <select
              value={templateId}
              onChange={e => setTemplateId(e.target.value)}
              style={styles.input}
            >
              <option value="">No template</option>
              {templates.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Assign To</label>
            <select
              value={assignedTo}
              onChange={e => setAssignedTo(e.target.value)}
              style={styles.input}
            >
              <option value="">Unassigned</option>
              {teamMembers.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>

          <div style={styles.modalActions}>
            <button onClick={onClose} style={styles.secondaryButton}>Cancel</button>
            <button onClick={handleCreate} style={styles.primaryButton}>Create</button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <div style={styles.container}>
        {/* Mobile Header */}
        {isMobile && (
          <div style={styles.mobileHeader}>
            <button onClick={() => setSidebarOpen(!sidebarOpen)} style={styles.hamburger}>
              ☰
            </button>
            <h1 style={styles.mobileTitle}>OnboardIT</h1>
            <button onClick={signOut} style={styles.mobileSignOut}>
              🚪
            </button>
          </div>
        )}

        {/* Sidebar */}
        <div style={{
          ...styles.sidebar,
          ...(isMobile && !sidebarOpen ? styles.sidebarHidden : {})
        }}>
          <div style={styles.logo}>
            <h1>OnboardIT</h1>
            <p style={styles.orgName}>{organization.name}</p>
          </div>

          <nav style={styles.nav}>
            <button
              onClick={() => { setCurrentView('dashboard'); setSidebarOpen(false); }}
              style={{
                ...styles.navItem,
                ...(currentView === 'dashboard' ? styles.navItemActive : {})
              }}
            >
              📊 Dashboard
            </button>
            <button
              onClick={() => { setCurrentView('onboardings'); setSidebarOpen(false); }}
              style={{
                ...styles.navItem,
                ...(currentView === 'onboardings' ? styles.navItemActive : {})
              }}
            >
              👥 Onboardings
            </button>
            <button
              onClick={() => { setCurrentView('templates'); setSidebarOpen(false); }}
              style={{
                ...styles.navItem,
                ...(currentView === 'templates' ? styles.navItemActive : {})
              }}
            >
              📋 Templates
            </button>
          </nav>

          {!isMobile && (
            <button onClick={signOut} style={styles.signOutButton}>
              Sign Out
            </button>
          )}
        </div>

        {/* Main Content */}
        <div style={styles.main}>
          {currentView === 'dashboard' && <DashboardView />}
          {currentView === 'onboardings' && <OnboardingsListView />}
          {currentView === 'templates' && <TemplatesView />}
          {currentView === 'detail' && selectedOnboarding && (
            <DetailView onboarding={selectedOnboarding} />
          )}
        </div>
      </div>

      {/* Modals */}
      {showTemplateEditor && (
        <TemplateEditor
          template={editingTemplate}
          onClose={() => {
            setShowTemplateEditor(false);
            setEditingTemplate(null);
          }}
        />
      )}

      {showNewOnboarding && (
        <NewOnboardingModal onClose={() => setShowNewOnboarding(false)} />
      )}

      {/* Mobile Overlay */}
      {isMobile && sidebarOpen && (
        <div style={styles.overlay} onClick={() => setSidebarOpen(false)} />
      )}
    </>
  );
};

// Styles
const styles = {
  container: {
    display: 'flex',
    height: '100vh',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    backgroundColor: '#f9fafb',
  },
  mobileHeader: {
    display: 'none',
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    height: '60px',
    backgroundColor: '#1f2937',
    color: 'white',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 16px',
    zIndex: 1000,
    boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
  },
  hamburger: {
    background: 'none',
    border: 'none',
    color: 'white',
    fontSize: '24px',
    cursor: 'pointer',
    padding: '8px',
  },
  mobileTitle: {
    margin: 0,
    fontSize: '18px',
    fontWeight: 'bold',
  },
  mobileSignOut: {
    background: 'none',
    border: 'none',
    color: 'white',
    fontSize: '20px',
    cursor: 'pointer',
    padding: '8px',
  },
  sidebar: {
    width: '260px',
    backgroundColor: '#1f2937',
    color: 'white',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    transition: 'transform 0.3s ease',
  },
  sidebarHidden: {
    transform: 'translateX(-100%)',
    position: 'fixed',
    height: '100vh',
    zIndex: 999,
  },
  overlay: {
    display: 'none',
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    zIndex: 998,
  },
  logo: {
    marginBottom: '32px',
  },
  orgName: {
    fontSize: '14px',
    color: '#9ca3af',
    marginTop: '4px',
  },
  nav: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  navItem: {
    background: 'none',
    border: 'none',
    color: 'white',
    padding: '12px 16px',
    textAlign: 'left',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '15px',
    transition: 'background 0.2s',
  },
  navItemActive: {
    backgroundColor: '#374151',
  },
  signOutButton: {
    padding: '12px',
    backgroundColor: '#374151',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '15px',
  },
  main: {
    flex: 1,
    overflow: 'auto',
    padding: '32px',
  },
  dashboardContainer: {
    maxWidth: '1200px',
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '20px',
    marginBottom: '32px',
  },
  statCard: {
    backgroundColor: 'white',
    padding: '24px',
    borderRadius: '12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
  },
  statNumber: {
    fontSize: '32px',
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: '8px',
  },
  statLabel: {
    fontSize: '14px',
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  recentSection: {
    marginTop: '32px',
  },
  sectionTitle: {
    fontSize: '20px',
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: '16px',
  },
  onboardingsList: {
    display: 'grid',
    gap: '16px',
  },
  onboardingCard: {
    backgroundColor: 'white',
    padding: '20px',
    borderRadius: '12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    cursor: 'pointer',
    transition: 'box-shadow 0.2s',
  },
  onboardingCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '12px',
  },
  onboardingName: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#111827',
  },
  onboardingPosition: {
    fontSize: '14px',
    color: '#6b7280',
    marginTop: '4px',
  },
  onboardingMeta: {
    display: 'flex',
    gap: '16px',
    fontSize: '14px',
    color: '#6b7280',
    marginBottom: '12px',
  },
  statusBadge: {
    padding: '6px 12px',
    borderRadius: '20px',
    fontSize: '12px',
    fontWeight: '500',
    color: 'white',
    textTransform: 'capitalize',
  },
  progressBar: {
    height: '8px',
    backgroundColor: '#e5e7eb',
    borderRadius: '4px',
    overflow: 'hidden',
    marginTop: '12px',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3b82f6',
    transition: 'width 0.3s',
  },
  progressText: {
    fontSize: '13px',
    color: '#6b7280',
    marginTop: '8px',
  },
  listView: {
    maxWidth: '1200px',
  },
  listHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '24px',
  },
  filterTabs: {
    display: 'flex',
    gap: '8px',
    marginBottom: '24px',
    overflowX: 'auto',
    paddingBottom: '8px',
  },
  filterTab: {
    padding: '8px 16px',
    backgroundColor: 'white',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    color: '#6b7280',
    textTransform: 'capitalize',
    whiteSpace: 'nowrap',
  },
  filterTabActive: {
    backgroundColor: '#3b82f6',
    color: 'white',
    borderColor: '#3b82f6',
  },
  detailView: {
    maxWidth: '900px',
  },
  backButton: {
    padding: '8px 16px',
    backgroundColor: 'white',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    color: '#6b7280',
    marginBottom: '24px',
  },
  detailHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '16px',
  },
  detailSubtitle: {
    fontSize: '14px',
    color: '#6b7280',
    marginTop: '4px',
  },
  detailMeta: {
    display: 'flex',
    gap: '24px',
    fontSize: '14px',
    color: '#6b7280',
    marginBottom: '16px',
  },
  categoryTabs: {
    display: 'flex',
    gap: '8px',
    marginTop: '24px',
    marginBottom: '16px',
    overflowX: 'auto',
    paddingBottom: '8px',
  },
  categoryTab: {
    padding: '8px 16px',
    backgroundColor: 'white',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    color: '#6b7280',
    textTransform: 'capitalize',
    whiteSpace: 'nowrap',
  },
  categoryTabActive: {
    backgroundColor: '#3b82f6',
    color: 'white',
    borderColor: '#3b82f6',
  },
  itemsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  checklistItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px',
    backgroundColor: 'white',
    borderRadius: '8px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  checklistItemCompleted: {
    opacity: 0.6,
  },
  checklistItemLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flex: 1,
  },
  checkbox: {
    width: '24px',
    height: '24px',
    border: '2px solid #d1d5db',
    borderRadius: '6px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '14px',
    flexShrink: 0,
  },
  checkboxChecked: {
    width: '24px',
    height: '24px',
    border: '2px solid #3b82f6',
    backgroundColor: '#3b82f6',
    borderRadius: '6px',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '14px',
    flexShrink: 0,
  },
  itemTitle: {
    fontSize: '15px',
    fontWeight: '500',
    color: '#111827',
  },
  itemCategory: {
    fontSize: '13px',
    color: '#6b7280',
    marginTop: '2px',
    textTransform: 'capitalize',
  },
  priorityBadge: {
    padding: '4px 12px',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: '500',
    color: 'white',
    textTransform: 'capitalize',
  },
  templateGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: '20px',
  },
  templateCard: {
    backgroundColor: 'white',
    padding: '20px',
    borderRadius: '12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
  },
  templateCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '12px',
  },
  templateCategory: {
    padding: '4px 12px',
    backgroundColor: '#e0e7ff',
    color: '#4f46e5',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: '500',
  },
  templateDescription: {
    fontSize: '14px',
    color: '#6b7280',
    marginBottom: '16px',
  },
  templateMeta: {
    display: 'flex',
    gap: '12px',
    fontSize: '13px',
    color: '#6b7280',
    marginBottom: '16px',
  },
  defaultBadge: {
    padding: '2px 8px',
    backgroundColor: '#dcfce7',
    color: '#16a34a',
    borderRadius: '8px',
    fontSize: '12px',
  },
  templateActions: {
    display: 'flex',
    gap: '8px',
  },
  modal: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2000,
    padding: '20px',
  },
  modalContent: {
    backgroundColor: 'white',
    borderRadius: '16px',
    padding: '24px',
    maxWidth: '600px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
  },
  formGroup: {
    marginBottom: '20px',
  },
  label: {
    display: 'block',
    fontSize: '14px',
    fontWeight: '500',
    color: '#374151',
    marginBottom: '8px',
  },
  input: {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    fontSize: '15px',
    boxSizing: 'border-box',
  },
  select: {
    padding: '10px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    fontSize: '14px',
  },
  addItemRow: {
    display: 'flex',
    gap: '8px',
    marginBottom: '16px',
    flexWrap: 'wrap',
  },
  addButton: {
    padding: '10px 16px',
    backgroundColor: '#3b82f6',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '18px',
    fontWeight: 'bold',
  },
  templateItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px',
    backgroundColor: '#f9fafb',
    borderRadius: '8px',
    marginBottom: '8px',
  },
  templateItemMeta: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
  },
  itemBadge: {
    padding: '4px 8px',
    borderRadius: '6px',
    fontSize: '11px',
    fontWeight: '500',
    color: 'white',
    backgroundColor: '#6b7280',
    textTransform: 'capitalize',
  },
  removeButton: {
    background: 'none',
    border: 'none',
    color: '#ef4444',
    cursor: 'pointer',
    fontSize: '24px',
    padding: '0 8px',
  },
  modalActions: {
    display: 'flex',
    gap: '12px',
    justifyContent: 'flex-end',
    marginTop: '24px',
  },
  primaryButton: {
    padding: '10px 20px',
    backgroundColor: '#3b82f6',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '15px',
    fontWeight: '500',
  },
  secondaryButton: {
    padding: '10px 20px',
    backgroundColor: 'white',
    color: '#374151',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '15px',
  },
  dangerButton: {
    padding: '10px 20px',
    backgroundColor: '#ef4444',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '15px',
  },
  deleteButton: {
    marginTop: '24px',
    padding: '10px 20px',
    backgroundColor: '#ef4444',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '15px',
  },
  emptyState: {
    textAlign: 'center',
    padding: '48px 20px',
  },
  emptyStateIcon: {
    fontSize: '64px',
    marginBottom: '16px',
  },
  emptyStateText: {
    fontSize: '16px',
    color: '#6b7280',
    marginBottom: '24px',
  },
  authContainer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    backgroundColor: '#f9fafb',
    padding: '20px',
  },
  authBox: {
    backgroundColor: 'white',
    padding: '40px',
    borderRadius: '16px',
    boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
    maxWidth: '400px',
    width: '100%',
  },
  authTitle: {
    fontSize: '24px',
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: '8px',
    textAlign: 'center',
  },
  authSubtitle: {
    fontSize: '14px',
    color: '#6b7280',
    marginBottom: '24px',
    textAlign: 'center',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  error: {
    padding: '12px',
    backgroundColor: '#fee2e2',
    color: '#dc2626',
    borderRadius: '8px',
    fontSize: '14px',
  },
  switchButton: {
    background: 'none',
    border: 'none',
    color: '#3b82f6',
    cursor: 'pointer',
    fontSize: '14px',
    marginTop: '8px',
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100vh',
  },
  spinner: {
    width: '40px',
    height: '40px',
    border: '4px solid #e5e7eb',
    borderTop: '4px solid #3b82f6',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
};

// Add CSS for mobile responsive and animations
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  @media (max-width: 768px) {
    .${styles.mobileHeader} {
      display: flex !important;
    }
    
    .${styles.main} {
      margin-top: 60px;
      padding: 16px !important;
    }
    
    .${styles.sidebar} {
      position: fixed !important;
      top: 60px;
      left: 0;
      height: calc(100vh - 60px) !important;
      z-index: 999;
    }
    
    .${styles.overlay} {
      display: block !important;
    }
    
    .${styles.statsGrid} {
      grid-template-columns: repeat(2, 1fr) !important;
      gap: 12px !important;
    }
    
    .${styles.modalContent} {
      margin: 20px;
      max-height: calc(100vh - 40px);
    }
    
    .${styles.addItemRow} {
      flex-direction: column;
    }
    
    .${styles.addItemRow} select {
      width: 100%;
    }
  }

  * {
    -webkit-tap-highlight-color: transparent;
  }

  button {
    touch-action: manipulation;
  }
`;
document.head.appendChild(styleSheet);

// Wrap with AuthProvider
const App = () => (
  <AuthProvider>
    <OnboardIT />
  </AuthProvider>
);

export default App;
