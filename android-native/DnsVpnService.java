package com.zyrofficial.pingradardns;

import android.content.Intent;
import android.net.VpnService;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DnsVpnService extends VpnService {
    private static final String TAG = "DnsVpnService";
    public static final String ACTION_CONNECT = "com.zyrofficial.pingradardns.CONNECT";
    public static final String ACTION_DISCONNECT = "com.zyrofficial.pingradardns.DISCONNECT";
    public static final String EXTRA_DNS_LIST = "dns_list";
    public static final String EXTRA_SERVER_NAME = "server_name";

    private static volatile boolean running = false;

    private ParcelFileDescriptor vpnInterface;
    private Thread packetLoopThread;
    private ExecutorService workerPool;
    private final Object writeLock = new Object();
    private volatile List<String> activeResolvers = Arrays.asList("1.1.1.1", "8.8.8.8", "9.9.9.9");

    public static boolean isRunning() {
        return running;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_DISCONNECT.equals(intent.getAction())) {
            stopVpn();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (intent != null) {
            ArrayList<String> list = intent.getStringArrayListExtra(EXTRA_DNS_LIST);
            if (list != null && !list.isEmpty()) {
                activeResolvers = new ArrayList<>(list);
            }
        }

        startVpn();
        return START_STICKY;
    }

    private synchronized void startVpn() {
        stopVpn();

        try {
            Builder builder = new Builder();
            builder.setSession("Ping Radar DNS");
            builder.setMtu(1500);
            builder.addAddress("10.111.111.1", 32);
            builder.addDnsServer("10.111.111.2");
            builder.addRoute("10.111.111.2", 32);

            try {
                builder.addDisallowedApplication(getPackageName());
            } catch (Exception ignored) {
            }

            vpnInterface = builder.establish();
            if (vpnInterface == null) {
                Log.e(TAG, "Failed to establish VPN interface");
                running = false;
                return;
            }

            running = true;
            workerPool = Executors.newFixedThreadPool(8);

            packetLoopThread = new Thread(this::runPacketLoop, "DnsVpnLoop");
            packetLoopThread.start();
            Log.i(TAG, "DNS VPN started with resolvers: " + activeResolvers);
        } catch (Exception e) {
            Log.e(TAG, "Error starting VPN", e);
            running = false;
        }
    }

    private void runPacketLoop() {
        FileInputStream in = new FileInputStream(vpnInterface.getFileDescriptor());
        FileOutputStream out = new FileOutputStream(vpnInterface.getFileDescriptor());
        byte[] buffer = new byte[32767];

        while (running && vpnInterface != null) {
            try {
                int length = in.read(buffer);
                if (length <= 0) {
                    continue;
                }
                final byte[] packetCopy = Arrays.copyOf(buffer, length);
                if (workerPool != null && !workerPool.isShutdown()) {
                    workerPool.execute(() -> handlePacket(packetCopy, out));
                }
            } catch (IOException e) {
                if (running) {
                    Log.e(TAG, "TUN read error", e);
                }
                break;
            }
        }
    }

    private void handlePacket(byte[] packet, FileOutputStream out) {
        if (packet.length < 28) return;

        int version = (packet[0] >> 4) & 0x0F;
        if (version != 4) return;

        int ihl = (packet[0] & 0x0F) * 4;
        if (ihl < 20 || packet.length < ihl + 8) return;

        int protocol = packet[9] & 0xFF;
        if (protocol != 17) return;

        int srcPort = ((packet[ihl] & 0xFF) << 8) | (packet[ihl + 1] & 0xFF);
        int dstPort = ((packet[ihl + 2] & 0xFF) << 8) | (packet[ihl + 3] & 0xFF);
        if (dstPort != 53) return;

        int udpLen = ((packet[ihl + 4] & 0xFF) << 8) | (packet[ihl + 5] & 0xFF);
        int dnsOffset = ihl + 8;
        int dnsLen = Math.min(udpLen - 8, packet.length - dnsOffset);
        if (dnsLen <= 0) return;

        byte[] dnsQuery = Arrays.copyOfRange(packet, dnsOffset, dnsOffset + dnsLen);
        byte[] dnsResponse = queryResolversWithFailover(dnsQuery);
        if (dnsResponse == null || dnsResponse.length == 0) return;

        byte[] replyPacket = buildIpv4UdpResponse(packet, ihl, srcPort, dstPort, dnsResponse);
        synchronized (writeLock) {
            try {
                if (running && out != null) {
                    out.write(replyPacket);
                }
            } catch (IOException e) {
                Log.e(TAG, "TUN write error", e);
            }
        }
    }

    private byte[] queryResolversWithFailover(byte[] query) {
        List<String> resolvers = new ArrayList<>(activeResolvers);
        for (String resolverIp : resolvers) {
            if (resolverIp == null || resolverIp.trim().isEmpty()) continue;
            DatagramSocket socket = null;
            try {
                socket = new DatagramSocket();
                protect(socket);
                socket.setSoTimeout(1800);
                InetAddress addr = InetAddress.getByName(resolverIp.trim());
                DatagramPacket reqPacket = new DatagramPacket(query, query.length, addr, 53);
                socket.send(reqPacket);

                byte[] respBuf = new byte[4096];
                DatagramPacket respPacket = new DatagramPacket(respBuf, respBuf.length);
                socket.receive(respPacket);
                return Arrays.copyOf(respBuf, respPacket.getLength());
            } catch (Exception e) {
                Log.w(TAG, "Resolver " + resolverIp + " failed, trying backup: " + e.getMessage());
            } finally {
                if (socket != null) {
                    socket.close();
                }
            }
        }
        return null;
    }

    private byte[] buildIpv4UdpResponse(
            byte[] reqPacket,
            int reqIhl,
            int clientPort,
            int dnsPort,
            byte[] dnsPayload
    ) {
        int ipHeaderLen = 20;
        int udpHeaderLen = 8;
        int totalLen = ipHeaderLen + udpHeaderLen + dnsPayload.length;
        byte[] resp = new byte[totalLen];

        resp[0] = 0x45;
        resp[1] = 0x00;
        resp[2] = (byte) ((totalLen >> 8) & 0xFF);
        resp[3] = (byte) (totalLen & 0xFF);
        resp[4] = reqPacket[4];
        resp[5] = reqPacket[5];
        resp[6] = 0x40;
        resp[7] = 0x00;
        resp[8] = 64;
        resp[9] = 17;
        resp[10] = 0;
        resp[11] = 0;

        System.arraycopy(reqPacket, 16, resp, 12, 4);
        System.arraycopy(reqPacket, 12, resp, 16, 4);

        int ipSum = computeChecksum(resp, 0, ipHeaderLen);
        resp[10] = (byte) ((ipSum >> 8) & 0xFF);
        resp[11] = (byte) (ipSum & 0xFF);

        int udpLen = udpHeaderLen + dnsPayload.length;
        resp[20] = (byte) ((dnsPort >> 8) & 0xFF);
        resp[21] = (byte) (dnsPort & 0xFF);
        resp[22] = (byte) ((clientPort >> 8) & 0xFF);
        resp[23] = (byte) (clientPort & 0xFF);
        resp[24] = (byte) ((udpLen >> 8) & 0xFF);
        resp[25] = (byte) (udpLen & 0xFF);
        resp[26] = 0;
        resp[27] = 0;

        System.arraycopy(dnsPayload, 0, resp, 28, dnsPayload.length);

        int udpSum = computeUdpChecksum(resp, 12, 16, 20, udpLen);
        resp[26] = (byte) ((udpSum >> 8) & 0xFF);
        resp[27] = (byte) (udpSum & 0xFF);

        return resp;
    }

    private int computeChecksum(byte[] buf, int offset, int length) {
        long sum = 0;
        int i = offset;
        while (length > 1) {
            sum += ((buf[i] & 0xFF) << 8) | (buf[i + 1] & 0xFF);
            i += 2;
            length -= 2;
        }
        if (length > 0) {
            sum += (buf[i] & 0xFF) << 8;
        }
        while ((sum >> 16) != 0) {
            sum = (sum & 0xFFFF) + (sum >> 16);
        }
        return (int) (~sum & 0xFFFF);
    }

    private int computeUdpChecksum(
            byte[] packet,
            int srcIpOffset,
            int dstIpOffset,
            int udpOffset,
            int udpLen
    ) {
        ByteBuffer pseudo = ByteBuffer.allocate(12 + udpLen);
        pseudo.put(packet, srcIpOffset, 4);
        pseudo.put(packet, dstIpOffset, 4);
        pseudo.put((byte) 0);
        pseudo.put((byte) 17);
        pseudo.putShort((short) udpLen);
        pseudo.put(packet, udpOffset, udpLen);
        int sum = computeChecksum(pseudo.array(), 0, pseudo.capacity());
        return sum == 0 ? 0xFFFF : sum;
    }

    private synchronized void stopVpn() {
        running = false;
        if (workerPool != null) {
            workerPool.shutdownNow();
            workerPool = null;
        }
        if (packetLoopThread != null) {
            packetLoopThread.interrupt();
            packetLoopThread = null;
        }
        if (vpnInterface != null) {
            try {
                vpnInterface.close();
            } catch (IOException ignored) {
            }
            vpnInterface = null;
        }
    }

    @Override
    public void onRevoke() {
        stopVpn();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        stopVpn();
        super.onDestroy();
    }
          }
