'use client';

import React, { useState, useEffect } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import Label from '@/widgets/Label';
import FlooIcon from '@/icons/FlooIcon';
import Toast from '@/utils/toast';
import { updateMcpDataAction } from '@/actions/user';
import { encryptedData } from '@/utils/helper';
import { MCP_CODES } from '@/components/Mcp/MCPAppList';
import MCPDisconnectDialog from '../Shared/MCPDisconnectDialog';

interface FlooConfigModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConnect?: () => void;
    mcpData?: any;
}

const FlooConfigModal: React.FC<FlooConfigModalProps> = ({ isOpen, onClose, onConnect, mcpData }) => {
    const [apiKey, setApiKey] = useState('');
    const [loading, setLoading] = useState(false);
    const [isConnected, setIsConnected] = useState(false);
    const [connectionData, setConnectionData] = useState<any>(null);
    const [showDisconnectDialog, setShowDisconnectDialog] = useState(false);

    useEffect(() => {
        // Check if Floo is already configured from mcpData
        if (mcpData && mcpData[MCP_CODES.FLOO]) {
            setIsConnected(true);
            setConnectionData(mcpData[MCP_CODES.FLOO]);
        } else {
            setIsConnected(false);
            setConnectionData(null);
        }
    }, [mcpData]);

    const handleConnect = async () => {
        if (!apiKey.trim()) {
            Toast('Please enter a Floo API key', 'error');
            return;
        }


        setLoading(true);
        try {
            // Encrypt the API key
            const encryptedApiKey = encryptedData(apiKey);
            
            const payload: any = {
                api_key: encryptedApiKey,
                connectedAt: new Date().toISOString(),
                status: 'connected'
            };

            
            // Save to database
            const mcpDataKey = 'mcpdata.' + MCP_CODES.FLOO;
            await updateMcpDataAction({ [mcpDataKey]: payload, isDeleted: false });
            
            setIsConnected(true);
            setConnectionData(payload);
            setApiKey(''); // Clear the input for security
            Toast('Floo connected successfully!', 'success');
            if (onConnect) {
                onConnect();
            }
            // Close the modal after successful connection
            onClose();
        } catch (error) {
            console.error('Floo connection error:', error);
            Toast('Failed to connect to Floo', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleDisconnect = () => {
        setShowDisconnectDialog(true);
    };

    const handleConfirmDisconnect = async () => {
        setLoading(true);
        try {
            await updateMcpDataAction({
                mcpdata: {
                    [MCP_CODES.FLOO]: null
                },
                isDeleted: true
            });

            setIsConnected(false);
            setConnectionData(null);
            setShowDisconnectDialog(false);
            Toast('Successfully disconnected from Floo!', 'success');
            onClose();
        } catch (error) {
            console.error('Error disconnecting Floo:', error);
            Toast('Failed to disconnect from Floo. Please try again.', 'error');
        } finally {
            setLoading(false);
        }
    };


    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="md:max-w-[600px] max-w-[calc(100%-30px)] py-7 border-none">
                <DialogHeader className="px-[30px] pb-5 border-b">
                    <div className="flex items-center gap-3">
                        <FlooIcon className="size-6" />
                        <div>
                            <DialogTitle className="font-bold text-font-20">Configure Floo</DialogTitle>
                            <DialogDescription className="!text-b6 text-font-14">
                                Connect Floo to build and run production web apps with your agent.
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="px-5 md:px-10 py-5">
                    {!isConnected ? (
                        <div className="space-y-4">
                            <div className="bg-b2/10 p-4 rounded-lg">
                                <h3 className="font-semibold text-font-16 mb-2">Connect to Floo</h3>
                                <p className="text-b6 text-font-14 mb-4">
                                    Connect your Floo account to give your agent hosting, Postgres, auth, scheduled jobs and storage through Floo's MCP server.
                                </p>
                                
                                <div className="space-y-3 mb-4">
                                    <div>
                                        <Label title="API Key" />
                                        <input
                                            type="password"
                                            className="default-form-input"
                                            placeholder="Enter your Floo API key"
                                            value={apiKey}
                                            onChange={(e) => setApiKey(e.target.value)}
                                        />
                                        <p className="text-xs text-b6 mt-1">
                                            Create an API key in your Floo account settings. See https://getfloo.com/docs/guides/mcp for details.
                                        </p>
                                    </div>

                                </div>
                                
                                <button
                                    className="btn btn-black w-full"
                                    onClick={handleConnect}
                                    disabled={loading || !apiKey.trim()}
                                >
                                    {loading ? 'Connecting...' : 'Connect to Floo'}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            {/* Connection Status */}
                            <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                    <span className="font-semibold text-green-800">Connected to Floo</span>
                                </div>
                                {connectionData && (
                                    <div className="text-sm text-green-700">
                                        <p>Connected on {new Date(connectionData.connectedAt).toLocaleDateString()}</p>
                                        <p className="text-xs mt-1">Floo integration is active and ready for operations</p>
                                    </div>
                                )}
                            </div>

                            {/* Disconnect Button */}
                            <div className="border-t pt-4">
                                <h3 className="font-semibold text-font-16 mb-3 text-red-600">Danger Zone</h3>
                                <div className="bg-red-50 p-4 rounded-lg border border-red-200">
                                    <p className="text-red-700 text-sm mb-3">
                                        Disconnecting will remove the Floo integration and stop all Floo MCP related operations.
                                    </p>
                                    <button
                                        className="btn btn-outline-red"
                                        onClick={handleDisconnect}
                                        disabled={loading}
                                    >
                                        {loading ? 'Disconnecting...' : 'Disconnect Floo'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="flex items-center justify-center gap-2.5 pb-[30px] px-[30px]">
                    <button
                        className="btn btn-outline-black"
                        onClick={onClose}
                    >
                        Close
                    </button>
                </DialogFooter>
            </DialogContent>
            
            <MCPDisconnectDialog
                open={showDisconnectDialog}
                closeModal={() => setShowDisconnectDialog(false)}
                onDisconnect={handleConfirmDisconnect}
                serviceName="Floo"
                serviceIcon={<FlooIcon className="size-6" />}
                description="Are you sure you want to disconnect from Floo? This will remove the Floo integration and stop all Floo MCP related operations."
                loading={loading}
            />
        </Dialog>
    );
};

export default FlooConfigModal;

