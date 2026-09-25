import { useState, useEffect } from 'react';
import Layout from '../components/common/Layout';
import FundTracker from '../components/transparency/FundTracker';
import MilestoneProgressTracker from '../components/transparency/MilestoneProgressTracker';
import ImpactMetrics from '../components/transparency/ImpactMetrics';
import apiService from '../services/apiService';
import toast from 'react-hot-toast';

interface Project {
  id: string;
  name: string;
  totalFunding: number;
  currentFunding: number;
  status: string;
  category: string;
}

interface Milestone {
  id: string;
  title: string;
  status: string;
  targetDate: string;
  amountReleased?: number;
}

const ProgressBar = ({ progress }: { progress: number }) => {
  const progressPercentage = Math.min(progress, 100);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-gray-200 rounded-full h-2 w-24 overflow-hidden">
        <div
          className="bg-blue-600 h-2 rounded-full transition-all"
          {...({ style: { width: `${progressPercentage}%` } } as any)}
        />
      </div>
      <span className="text-sm text-gray-600">{progressPercentage.toFixed(0)}%</span>
    </div>
  );
};

export default function TransparencyPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Platform-wide statistics
  const [platformStats, setPlatformStats] = useState({
    totalProjects: 0,
    totalFunding: 0,
    totalInvestors: 0,
    totalFundsReleased: 0,
  });

  // Phase 9 components data
  const [fundData, setFundData] = useState({
    totalRaised: 0,
    targetFunding: 0,
    fundsReleased: 0,
    fundsLocked: 0,
  });

  const [impactData, setImpactData] = useState({
    infrastructure: null, // Removed mocked numbers
    social: null, // Removed mocked numbers
    environmental: null, // Removed mocked numbers
    sdgAlignment: {
      goals: [] as number[],
    },
  });

  const [milestonesData, setMilestonesData] = useState<any[]>([]);

  useEffect(() => {
    loadProjects();
  }, []);

  useEffect(() => {
    if (selectedProject) {
      loadMilestones(selectedProject.id);
    }
  }, [selectedProject]);

  const loadProjects = async () => {
    try {
      setLoading(true);
      const response = await apiService.getProjects();
      setProjects(response.data);

      // Calculate platform statistics
      const totalFunding = response.data.reduce((sum: number, p: any) => sum + (parseFloat(p.fundingGoal) || 0), 0);
      const totalRaised = response.data.reduce((sum: number, p: any) => sum + (parseFloat(p.fundsRaised) || 0), 0);
      const totalFundsReleased = response.data.reduce((sum: number, p: any) => sum + (parseFloat(p.fundsReleased) || 0), 0);
      
      const stats = {
        totalProjects: response.data.length,
        totalFunding: totalRaised,
        totalInvestors: response.data.reduce((sum: number, p: any) => sum + (p.investorCount || 0), 0),
        totalFundsReleased: totalFundsReleased,
      };
      setPlatformStats(stats);

      // Set fund data for FundTracker using real platform aggregates
      setFundData({
        totalRaised: totalRaised,
        targetFunding: totalFunding, 
        fundsReleased: totalFundsReleased,
        fundsLocked: totalRaised - totalFundsReleased,
      });

      // Auto-select first project
      if (response.data.length > 0) {
        setSelectedProject(response.data[0]);
        // Update impact data with actual SDG goals of selected project
        setImpactData(prev => ({
          ...prev,
          sdgAlignment: {
            goals: response.data[0].sdgGoals || [],
          }
        }));
      }
    } catch (error) {
      console.error('Failed to load projects:', error);
      toast.error('Failed to load projects');
    } finally {
      setLoading(false);
    }
  };

  const loadMilestones = async (projectId: string) => {
    try {
      const response = await apiService.get(`/milestones/project/${projectId}`);
      const milestones = response.data || [];
      
      // Transform to Phase 9 format
      const transformedMilestones = milestones.map((m: any, index: number) => ({
        id: m.id || `milestone-${index}`,
        name: m.title || m.name || `Milestone ${index + 1}`,
        description: m.description || 'Project milestone',
        targetDate: m.targetDate || new Date().toISOString(),
        completedDate: m.status === 'completed' ? m.completedDate || new Date().toISOString() : undefined,
        status: m.status || 'pending',
        fundReleaseAmount: m.amountReleased || 1000000,
        progressPercentage: m.progress || (m.status === 'completed' ? 100 : m.status === 'in-progress' ? 50 : 0),
        deliverables: m.deliverables || ['Key deliverable 1', 'Key deliverable 2'],
      }));
      
      setMilestonesData(transformedMilestones);
      setMilestones(milestones);
    } catch (error) {
      console.error('Failed to load milestones:', error);
      setMilestonesData([]); // Removed fallback mock data
    }
  };

  const filteredProjects = (projects || []).filter((project) => {
    if (statusFilter === 'all') return true;
    return project.status === statusFilter;
  });

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-screen">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Transparency & Analytics Dashboard</h1>
          <p className="text-gray-600">
            Real-time fund tracking, milestone progress, and measurable impact across all infrastructure projects
          </p>
        </div>

        {/* Project Selector */}
        <div className="mb-8 bg-white rounded-lg shadow-sm p-4">
          <div className="flex flex-wrap gap-4">
            <select
              value={selectedProject?.id || ''}
              onChange={(e) => {
                const project = projects.find((p) => p.id === e.target.value);
                setSelectedProject(project || null);
                if (project) {
                  setImpactData(prev => ({
                    ...prev,
                    sdgAlignment: {
                      goals: (project as any).sdgGoals || [],
                    }
                  }));
                }
              }}
              aria-label="Select project to view details"
              className="flex-1 min-w-[300px] px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="">Select a project to view details</option>
              {filteredProjects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name} - {project.category}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter projects by status"
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="funding">Funding</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        {/* Phase 9 Components */}
        <div className="space-y-8">
          {/* Fund Tracker - Real-time Fund Tracking */}
          <FundTracker data={fundData} />

          {/* Milestone Progress Tracker */}
          {milestonesData.length > 0 && (
            <MilestoneProgressTracker 
              milestones={milestonesData} 
              totalFunding={selectedProject?.totalFunding || fundData.totalRaised}
            />
          )}

          {/* Impact Metrics - SDG Aligned */}
          <ImpactMetrics 
            data={impactData} 
            projectName={selectedProject?.name || 'All Infrastructure Projects'}
          />
        </div>
      </div>
    </Layout>
  );
}
